---
title: "Frozen Version Process Isolation"
date: "2026-12-25T16:27:48+09:00"
---

# Frozen Version Process Isolation

- Status: seed
- Added: 2026-12-25
- Source month: 2026-12

## 한 줄 요약

구버전 API spec을 계속 지원해야 하지만 구버전 코드를 수정하고 싶지 않다면, 구버전을 **별도 artifact, 별도 process로 동결(frozen)해서 같은 deployment 안에 함께 실행**하고, 현재 버전이 요청의 version 식별자를 보고 localhost로 proxy하는 방식이 있다.

## 왜 중요한가

Backward compatibility 요구는 보통 "구버전도 지원해달라"는 한 문장으로 오지만, 실제로는 서로 다른 비용을 가진 선택지들의 집합이다.

- Adapter layer: 현재 코드베이스 안에 구버전 변환 로직이 영구히 산다.
- Multi-module: 모듈 경계로 보호하지만, 매 release마다 현재 dependency로 다시 compile되고 다시 검증된다.
- 별도 deployment + gateway routing: 격리는 가장 깨끗하지만 infra 팀의 작업이 필요하다.
- Frozen process: 구버전 artifact가 byte 단위로 변하지 않는다. 대신 process 운영 책임이 애플리케이션 팀으로 이동한다.

핵심 질문은 "어떤 architecture가 가장 좋은가"가 아니라 **"누가 만들고, 누가 운영하고, 구버전이 얼마나 오래 사는가"**다.

## 핵심 개념

- frozen artifact
- process isolation vs module isolation
- version routing identity
- localhost proxy
- expand-and-contract (parallel change)
- strangler fig
- sunset condition
- blast radius
- ownership boundary

## 내가 이해한 예

```text
client (old spec / new spec)
        |
existing gateway (unchanged)
        |
main application (main port)
   - 요청에서 version 식별
   - new spec: 직접 처리
   - old spec: localhost로 proxy
        |
frozen old-version process (localhost-only port)
   - 기존 artifact 그대로
   - 별도 JVM, heap cap, log file
```

외부에서 보면 deployment 하나, port 하나다. Infra 변경이 없다. 대신 start script가 구버전 process를 먼저 띄우고 health check를 기다린 뒤 main을 시작해야 하며, 구버전 process가 죽었을 때 restart/alert 책임도 우리에게 있다.

## 경우에 따라 답이 달라진다

- 구버전을 지원하는 artifact가 이미 있는가? 없으면 누군가는 구버전 spec을 한 번은 구현해야 한다. 그때는 compatibility service를 만들어 동결하거나 adapter를 둔다.
- 요청이 version을 식별할 수 있는가? header, client ID, path, certificate 중 하나로 식별할 수 없으면 어떤 routing도 동작하지 않는다. 이것이 첫 번째로 확정해야 할 사실이다.
- 살아 있는 version이 몇 개인가? 2개면 frozen process가 단순하다. 10개면 process가 10개가 되므로 adapter + contract test + sunset 프로그램이 낫다.
- DB를 공유하는가? 공유한다면 routing 방식과 무관하게 expand-and-contract migration이 필수다. 동결된 코드와 진화하는 schema의 조합이 가장 흔한 파손 경로다.
- 구버전 traffic이 영구적인가? 그렇다면 "임시 호환"이 아니라 영구적인 두 번째 API로 취급하고 SLO와 예산을 따로 잡아야 한다.
- spec 차이가 field 수준인가, behavior 수준인가? field 수준이면 adapter로 충분하고, behavior(규칙, 인증, error semantics) 수준이면 process 격리가 값을 한다.

## 헷갈리는 점

- "Frozen"의 의미가 두 가지다. "그 코드를 바꾸지 않기로 합의했다"면 multi-module로 충분하다. "그 artifact가 절대 변하면 안 된다"면 multi-process여야 한다.
- 보안 패치와 동결은 충돌한다. 구버전 artifact에 취약한 library가 생기면, 언제 unfreeze해서 patch하고 다시 동결할지 정책을 사건 전에 정해야 한다.
- Stateful session, WebSocket, streaming은 request 단위 routing으로 부족하다. 연결 단위 stickiness와 proxy의 upgrade 지원이 필요하다.
- Batch, callback, webhook 같은 비동기 경로는 HTTP header의 version 식별자를 잃는다. job/callback metadata에 version이 함께 다녀야 한다.

## 다시 떠올리기

Q. Multi-module과 multi-process의 차이는?
A. Multi-module은 하나의 artifact/JVM 안에서 모듈 경계로 보호하는 것이고, 매 release마다 다시 compile·검증된다. Multi-process는 별도 artifact를 별도 JVM으로 실행해 byte 단위로 동결하는 것이다.

Q. Frozen process 방식에서 가장 먼저 확정해야 할 것은?
A. 요청이 version을 어떻게 식별하는가. 식별자가 없으면 routing 자체가 불가능하다.

Q. DB를 공유할 때 필수인 것은?
A. Expand-and-contract migration. 새 schema 변경이 구버전 query를 깨지 않아야 한다.

## Related

- [Deployment Convergence and Isolation](deployment-convergence-and-isolation.md)
- [Infrastructure State Boundaries](infrastructure-state-boundaries.md)
- [Progressive Delivery for Foundational Platforms](progressive-delivery-for-foundational-platforms.md)

## Sources

- Martin Fowler, *Strangler Fig Application*
  https://martinfowler.com/bliki/StranglerFigApplication.html
- Danilo Sato / Martin Fowler, *Parallel Change*
  https://www.martinfowler.com/bliki/ParallelChange.html
- 일반화된 설계 논의에서 도출한 패턴 메모. 실제 prototype 검증은 아직 수행하지 않았다.
