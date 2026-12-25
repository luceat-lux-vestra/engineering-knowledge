---
title: "Reading Row Estimates in PostgreSQL EXPLAIN"
date: "2026-12-13T19:47:37+09:00"
---

# Reading Row Estimates in PostgreSQL EXPLAIN

- Status: seed
- Added: 2026-12-13
- Source month: 2026-04

## 한 줄 요약

`EXPLAIN ANALYZE`에서 같은 노드의 예상 출력 행 수와 실제 출력 행 수를 비교하면, 실행 계획이 잘못된 가정 위에서 만들어졌는지 확인할 수 있다. **추정이 맞아지는 것과 쿼리가 빨라지는 것은 별개다.**

## 왜 중요한가

예상보다 많은 행이 조인에 들어가면, 소량을 전제로 선택한 계획이 실제 데이터에서는 비쌀 수 있다. 상위 노드가 느리다고 그 노드부터 고치기보다, 자식 쪽으로 내려가 큰 오차가 처음 생긴 조건을 찾는 편이 낫다. 이 쿼리가 느려도 실제 사용자 요청의 병목인지는 [End-to-End Latency Optimization](../patterns/end-to-end-latency-optimization.md) 관점에서 따로 확인한다.

## 핵심 개념

- `rows`는 플래너가 예상한 **노드의 출력 행 수**다. 스캔한 전체 행 수가 아니다.
- `actual rows`는 노드 1회 실행당 평균 출력 행 수다. 같은 노드의 `rows`와 비교할 때는 둘 다 1회 실행 기준으로 보고, 총 출력량을 가늠하려면 `loops`를 곱하되, 표시된 평균 행 수에 반올림이 있으면 이 값은 근사치다.
- `LIMIT`처럼 상위 노드가 일찍 읽기를 멈추면 예상치와 실제치가 다를 수 있다. 차이를 바로 통계 오류로 보지 않는다.

## 내가 이해한 예

전체 주문에서 `pending`은 약 10.9%지만 테넌트 42의 주문은 전부 `pending`이라고 하자. 두 조건을 독립으로 보면 테넌트 42의 1,000건 중 약 109건만 맞을 것 같다. 실제로는 1,000건 모두 해당한다.

실험 전용 테스트 DB의 새 연결(활성 트랜잭션이 없는 세션)에서 아래 SQL 블록 전체를 실행한다. 기존 작업과 세션을 공유하지 않는다. 임시 테이블과 그 통계만 사용하며 마지막에 롤백한다. 통계 이름을 생략하면 대상 테이블과 같은 임시 스키마에서 이름을 자동으로 정한다.

~~~sql
BEGIN;
CREATE TEMP TABLE ek_orders (tenant_id integer, status text);
INSERT INTO ek_orders
SELECT i % 100,
       CASE WHEN i % 100 = 42 OR (i / 100) % 10 = 0
            THEN 'pending' ELSE 'paid' END
FROM generate_series(0, 99999) AS g(i);
ALTER TABLE ek_orders ALTER COLUMN tenant_id SET STATISTICS 1000;
ALTER TABLE ek_orders ALTER COLUMN status SET STATISTICS 1000;
ANALYZE ek_orders;

EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)
SELECT tenant_id, status FROM ek_orders
WHERE tenant_id = 42 AND status = 'pending';

CREATE STATISTICS (mcv)
ON tenant_id, status FROM ek_orders;
ANALYZE ek_orders;

EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)
SELECT tenant_id, status FROM ek_orders
WHERE tenant_id = 42 AND status = 'pending';
ROLLBACK;
~~~

PostgreSQL 19.0 (PGlite 0.6.3) 재현 결과:

| 조건 | 실행 노드 | 예상 행 | 실제 행 | 필터에서 제외 | 로컬 버퍼 히트 |
| --- | --- | ---: | ---: | ---: | ---: |
| 컬럼별 통계 | Seq Scan | 109 | 1,000 | 99,000 | 541 |
| 다변량 빈도 통계 추가 후 | Seq Scan | 1,000 | 1,000 | 99,000 | 541 |

양쪽 모두 `loops=1`이다. 처음부터 `ANALYZE`를 했으므로 오래된 통계가 문제인 사례는 아니다. `mcv`는 자주 나타나는 **값의 조합**을 기록해서 이 테넌트의 편향을 반영한다. 실행 방식과 읽은 데이터는 그대로여서, 이 결과로 속도가 빨라졌다고 결론 내릴 수는 없다.

AppSignal의 피드 사례에서도 `Sort`의 300행 대 1,500행 차이가 바로 아래 `Hash Join`에 이미 나타난다. 그 예제에 위 처방을 그대로 적용하라는 뜻은 아니다. 상위 노드가 물려받은 오차와 그 노드에서 처음 생긴 오차를 구별하는 예다.

## 헷갈리는 점

- **언제 통계를 손보나?** 단일 조건부터 빗나가면 먼저 분포가 바뀌었는지, 통계가 최신인지 본다. 단일 조건은 맞는데 같은 테이블의 조건을 묶을 때만 크게 틀리면 다변량 통계를 검토한다. 테이블 간 조인의 선택도 추정에는 이 통계가 직접 쓰이지 않는다.
- **언제 인덱스를 검토하나?** 행 수 추정이 맞는데도 실제로 읽고 버리는 행이나 버퍼 접근이 많고 쿼리 비용이 문제일 때다. `Seq Scan`이라는 이름만으로 부족하다고 판단하지 않는다.
- **어떻게 확인하나?** 같은 쿼리와 비슷한 데이터 분포에서 예상·실제 행 수, 노드 종류, 버퍼를 다시 비교한다. `EXPLAIN ANALYZE`는 실제 실행하므로 쓰기 쿼리나 무거운 쿼리를 운영에서 무심코 실행하지 않는다.

## 다시 떠올리기

Q. 추정이 109행에서 1,000행으로 맞아졌는데 왜 여전히 순차 스캔일까?

A. 통계는 플래너가 데이터 분포를 보는 방식을 바꾼다. 테이블을 읽는 경로나 실제 읽기 비용까지 자동으로 바꾸지는 않는다.

## Related

- [End-to-End Latency Optimization](../patterns/end-to-end-latency-optimization.md)

## Sources

- [PostgreSQL: Using EXPLAIN](https://www.postgresql.org/docs/19/using-explain.html)
- [PostgreSQL: CREATE STATISTICS](https://www.postgresql.org/docs/19/sql-createstatistics.html)
- [AppSignal: Debugging Slow Ecto Queries with AppSignal](https://blog.appsignal.com/2026/04/02/debugging-slow-ecto-queries-with-appsignal.html)
