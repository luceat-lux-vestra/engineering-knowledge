---
title: "Frozen Version Process Isolation"
date: "2026-12-25T16:27:48+09:00"
---

# Frozen Version Process Isolation

- Status: seed
- Added: 2026-12-25
- Source month: 2026-12

## 한 줄 요약

구버전 API spec을 계속 지원해야 하지만 구버전 코드를 수정하고 싶지 않다면, 구버전을 **별도 artifact, 별도 process로 동결(frozen)해서 같은 deployment 안에 함께 실행**하고, 현재 버전이 요청의 version 식별자를 보고 localhost로 proxy하는 방식이 있다. 단, 이 방식은 version 식별, artifact 존재, deployment 제어권, 데이터 공유 방식 같은 **전제 조건(preconditions)**이 성립할 때만 성립한다.

## 왜 중요한가

Backward compatibility 요구는 보통 "구버전도 지원해달라"는 한 문장으로 오지만, 실제로는 서로 다른 비용을 가진 선택지들의 집합이다.

- Adapter layer: 현재 코드베이스 안에 구버전 변환 로직이 영구히 산다. 수정은 한 곳에서 끝나지만, 구버전 behavior가 현재 코드의 모든 release와 함께 다시 검증된다.
- Multi-module: 모듈 경계로 구버전 코드를 보호하지만, 하나의 artifact/JVM 안에서 현재 dependency로 다시 compile되고 다시 검증된다. "바꾸지 않기로 합의"한 동결이지 artifact 동결이 아니다.
- 별도 deployment + front gateway routing: 격리는 가장 깨끗하고 독립 배포가 가능하지만, port, route, deployment target을 infra 팀이 만들어야 한다.
- Compatibility service: 구버전 spec을 현재 spec으로 번역하는 작은 서비스를 한 번 만들어 동결한다. 구버전 artifact가 없을 때의 선택지다.
- Frozen process: 구버전 artifact가 byte 단위로 변하지 않는다. 대신 process supervision, resource budget, health, logging 같은 운영 책임이 애플리케이션 팀으로 이동한다.

핵심 질문은 "어떤 architecture가 가장 좋은가"가 아니라 **"누가 만들고, 누가 운영하고, 구버전이 얼마나 오래 살고, 어떤 전제가 이미 성립해 있는가"**다. 조직 경계(infra 팀이 내 통제 밖에 있는가)가 기술적 우열보다 먼저 답을 정하는 경우가 많다.

## 핵심 개념

- frozen artifact vs frozen code agreement
- process isolation vs module isolation vs deployment isolation
- version routing identity
- localhost proxy / embedded gateway
- expand-and-contract (parallel change)
- strangler fig
- contract test
- process supervision
- readiness vs liveness
- blast radius
- ownership boundary
- sunset condition
- unfreeze policy

## 전제 조건 (preconditions)

이 패턴을 검토하기 전에 아래 사실이 확정되어야 한다. 하나라도 미확정이면 설계가 아니라 질문 목록이 먼저다.

### 1. Version 식별이 가능한가

요청이 어느 spec version인지 서버가 알 수 있어야 routing이 가능하다.

- 가능한 식별자: URL path, header, client ID / API key, mTLS certificate, source IP, tenant/group ID
- 식별자가 없거나 신뢰할 수 없으면 어떤 routing 설계도 동작하지 않는다. 이때 첫 작업은 architecture가 아니라 client와의 식별자 합의다.
- 식별자는 인증(authentication)과 연결되어야 한다. client가 header 하나로 다른 version을 사칭할 수 있으면, version routing이 권한 우회 경로가 된다.
- 비동기 경로(batch job, callback, webhook, message queue)는 HTTP header를 잃는다. job/callback metadata에 version이 함께 다녀야 한다.
- Stateful session, WebSocket, streaming은 request 단위 routing으로 부족하다. 연결 단위 stickiness와 proxy의 protocol upgrade 지원이 필요하다.

### 2. 구버전을 지원하는 artifact가 이미 존재하는가

- 존재한다: frozen process의 이상적인 경우. 기존 artifact를 그대로 동결한다.
- 존재하지 않는다: 누군가는 구버전 spec을 한 번은 구현해야 한다. 선택지는 compatibility service를 만들어 동결하거나, adapter를 현재 코드에 두는 것뿐이다. "구버전을 수정하지 않는다"는 요구는 이 경우 성립하지 않는다.
- 존재하지만 실행 환경이 사라졌다: 구버전 JDK, OS library, 설정 형식이 현재 환경에서 동작하는지 먼저 검증해야 한다. Artifact 동결은 runtime 동결까지 보장하지 않는다.

### 3. Deployment를 누가 제어하는가

제어권은 한 덩어리가 아니다. Start script, deployment package 내용물, container manifest, process 실행 정책이 각각 다른 팀 소유일 수 있고, 어느 조각을 우리가 바꿀 수 있는지가 설계를 정한다.

- Start script를 우리 팀이 소유한다: script가 구버전 process를 먼저 띄우고 main을 시작하는 가장 단순한 multi-process가 가능하다.
- **Start script는 infra 팀 소유이고 바꿀 수 없지만, deployment package 내용물(artifact)은 우리 팀이 만든다**: script는 기존처럼 main artifact 하나만 실행한다. 대신 **main application이 구버전 process를 child process로 직접 spawn하고 supervision까지 맡는다.** 외부에서 보면 deployment 하나, external port 하나, start script 변경 없음이다. 이 패턴이 성립하려면 아래 실행 환경 전제가 필요하다.
  - Main process가 child process를 exec할 수 있다. 보안 정책(seccomp, noexec mount, process 수 제한)이 이를 막지 않는다.
  - 구버전 artifact를 package에 함께 넣을 수 있다. Package에 파일 하나만 허용되면, 구버전 artifact를 main artifact 안에 resource로 embed해 runtime에 추출하는 방법까지 검토해야 한다. 추출 위치의 쓰기/실행 권한과 무결성 검증이 추가 전제가 된다.
  - Localhost port bind가 허용된다. 외부 port 추가와 달리 localhost bind는 보통 infra 변경이 아니지만, 환경에 따라 금지될 수 있다.
  - 두 JVM의 합산 memory/CPU가 기존 limit 안에 들어간다. Limit 증설이 필요하면 그 순간 infra 작업이 된다.
  - Infra의 monitoring/health check가 "process 하나"를 가정하지 않는다. Child process 존재 자체가 경보나 정책 위반으로 잡히면 안 된다.
- Container manifest(Docker Compose, Kubernetes)를 우리 팀이 소유한다: sidecar container도 같은 효과를 낸다. 단, manifest 변경이 infra 승인을 거치는 조직에서는 이름만 다를 뿐 infra 작업이다.
- 아무것도 제어하지 못한다: 애플리케이션 내부 routing(multi-module, adapter)이 유일한 선택지다.
- 환경 매핑도 확인해야 한다. 우리 쪽은 dev/stg/prd뿐인데 client 쪽 group이 여럿이면, 각 group이 어느 환경에 붙는지, group별 테스트 환경이 존재하는지가 필요하다.

### 4. 데이터를 공유하는가

- DB 공유: routing 방식과 무관하게 expand-and-contract migration이 필수다. 동결된 코드와 진화하는 schema의 조합이 가장 흔한 파손 경로다. Column rename/drop은 한 번에 하지 않고, 추가 → 양쪽 쓰기/읽기 전환 → 제거의 단계를 거친다.
- DB 분리: 가장 쉬운 경우. Schema coupling이 사라진다.
- 공유 cache, queue, file storage도 같은 질문을 받는다. 구버전이 쓰는 key format, message format이 바뀌면 동결된 process가 깨진다.
- 양쪽이 같은 데이터를 쓰면 동시성 규칙도 필요하다. 구버전의 transaction 경계와 현재 버전의 invariant가 충돌할 수 있다.

### 5. 규모와 수명

- 살아 있는 version 수: 2개면 frozen process가 단순하다. 10개면 process가 10개가 되어 supervision, memory, patch 비용이 선형으로 는다. 그때는 adapter + contract test + sunset 프로그램이 낫다.
- 구버전 traffic 규모: 작고 줄어드는 traffic이면 작은 heap으로 충분하다. 크거나 영구적이면 "임시 호환"이 아니라 영구적인 두 번째 API로 취급하고 SLO와 예산을 따로 잡아야 한다.
- 수명과 sunset: 모든 group이 결국 최신 spec으로 수렴하는가, 구버전이 영구히 남는가. 제거 조건(예: traffic 0이 N일 지속, client migration 완료)과 제거 결정권자를 처음에 합의해야 한다. 없으면 frozen process는 영원히 쌓인다.
- Spec 차이의 깊이: field 추가/rename/default 수준이면 adapter나 content negotiation으로 충분하다. Behavior(업무 규칙, 인증 방식, error semantics, 상태 전이) 수준이면 process 격리가 값을 한다.

## 내가 이해한 예

```text
client (old spec / new spec)
        |
existing gateway (unchanged, existing route/port)
        |
main application (main port)
   - 요청에서 version 식별 (인증과 연결)
   - new spec: 직접 처리
   - old spec: localhost로 proxy
        |
frozen old-version process (localhost-only port)
   - 기존 artifact byte 그대로
   - 별도 JVM, heap cap, thread pool, connection pool
   - 별도 log file, version label이 붙은 metric/trace
```

Deployment package 안에 두 artifact가 함께 들어간다. Start script가 infra 팀 소유라 바꿀 수 없는 경우, script는 기존처럼 main만 실행하고, **main이 시작 과정에서 구버전 process를 child로 spawn한 뒤 readiness를 확인하고 traffic을 받기 시작한다.** Infra 입장에서는 기존 deployment, 기존 external port, 기존 start script 그대로다.

Main이 supervisor를 겸하면 새로운 결합이 생긴다.

- Main이 죽으면 child도 함께 정리되어야 한다. 고아(orphan) process가 localhost port를 잡고 남아 있으면 다음 배포가 실패한다. 종료 signal 전파와 child reaping을 main이 책임진다.
- Child가 죽으면 main이 restart/backoff하거나, 최소한 health를 degraded로 보고해야 한다.
- Child의 stdout/stderr를 main log로 합칠지 별도 file로 보낼지 정한다. Infra log 수집이 main stdout만 본다면 별도 file은 보이지 않을 수 있다.
- Startup 순서가 main 내부로 들어오므로, main readiness는 child readiness를 포함해야 한다. Child가 안 떴는데 main이 traffic을 받으면 구버전 요청만 실패한다.

### Proxy가 지켜야 할 것

- Header 전달: 인증 정보, trace context, forwarded header를 정확히 넘기고, client가 위조할 수 있는 header는 main에서 제거/재설정한다.
- Timeout과 retry: proxy timeout은 구버전 처리 시간보다 길어야 하고, retry는 idempotency가 보장될 때만 한다. Retry 증폭이 구버전 process를 죽이는 경로가 될 수 있다.
- Backpressure: 구버전이 느려질 때 main의 thread/connection이 함께 고갈되지 않도록 별도 pool과 circuit breaker를 둔다.
- Error mapping: 구버전의 error 응답을 그대로 통과시킬지, 현재 형식으로 바꿀지 결정한다. 구버전 client는 구버전 error semantics를 기대한다.
- Localhost binding: 구버전 port는 localhost에만 bind한다. 외부에 열리면 gateway와 인증을 우회하는 뒷문이 된다.

### 운영 책임의 이동

Infra 변경이 없다는 것은 운영 책임이 사라진다는 뜻이 아니라 애플리케이션 팀으로 이동한다는 뜻이다.

- Supervision: 구버전 process가 죽으면 restart하거나 alert해야 한다. Main health가 green인데 구버전만 죽어 있는 상태가 가장 나쁜 실패 모드다. Main health endpoint는 구버전 상태를 포함해야 한다. Start script를 바꿀 수 없으면 이 supervision은 main application 내부 코드가 된다.
- Resource budget: 두 JVM이 기존 memory/CPU limit을 나눠 쓴다. 구버전 heap은 traffic에 맞게 작게 cap하고, 합산 사용량을 부하 상태에서 측정해야 한다. CPU throttling이 걸리면 두 process가 함께 느려진다.
- Logging/observability: 아래 별도 항목 참조. 구버전 traffic, error, latency를 따로 볼 수 없으면 sunset 판단도 불가능하다.
- Configuration/secrets: process별 설정(port, profile, credential)이 필요하고, secret을 deployment package에 복제하지 않고 양쪽에 주입해야 한다.
- Graceful shutdown: 배포/종료 시 두 process 모두 in-flight 요청을 drain해야 한다. 종료 순서와 timeout을 정한다.
- Rollback: Main을 rollback해도 구버전 routing이 깨지지 않아야 한다. Routing 설정과 구버전 artifact version은 deployment package와 함께 versioning한다.
- Artifact provenance: 동결된 artifact의 checksum을 기록해 "정말 변하지 않았음"을 검증할 수 있어야 한다.

### Logging 설계

Multi-process에서 logging은 부수 사항이 아니라 설계 항목이다. 특히 동결된 구버전은 logging 설정조차 바꿀 수 없을 수 있다.

- 수집 경로: Infra log collector(filebeat, fluent-bit, journald, cloud logging 등)가 무엇을 수집하는가. Main stdout만 수집하면 child의 별도 log file은 보이지 않는다. 그 경우 child stdout/stderr를 main stdout으로 merge하거나, collector가 읽는 위치에 file을 둬야 한다.
- Pipe deadlock: Child 출력을 pipe로 받으면서 main이 계속 drain하지 않으면 pipe buffer가 차서 child가 block된다. 상속(inherit), file redirect, 전담 drain thread 중 하나로 명시적으로 설계한다.
- 동결된 logging 설정: 구버전 artifact의 log format, level, appender를 바꿀 수 없다면, 환경변수/system property로 조정 가능한 범위와 불가능한 범위를 구분한다. Format을 못 바꾸면 수집 단계에서 parsing 규칙을 version별로 둔다.
- 구조화와 상관관계: Timestamp(timezone 포함), level, service/version/group, pid, host/instance, trace ID, request ID, route, status, latency를 공통 field로 맞춘다. Main에서 child로 proxy할 때 trace context와 request ID를 header로 전파해야 두 process의 log를 한 요청으로 이을 수 있다.
- Interleaving: 두 process가 같은 stdout/file에 쓰면 line 단위 원자성이 필요하다. Stack trace 같은 multiline log가 섞이면 parsing이 깨지므로, JSON 한 줄 log나 process별 file 분리가 안전하다.
- Rotation과 disk: Process별 file이면 rotation 주체(logrotate, appender, collector), 보존 기간, disk quota를 정한다. 동결된 구버전의 appender가 rotation 후 file을 다시 여는지(copytruncate vs rename)도 확인한다. Disk full은 두 process를 함께 죽인다.
- 중복과 비용: Proxy(main)와 child가 같은 error를 각각 log하면 중복 집계된다. 어느 쪽이 원본 error를 남기고 어느 쪽이 routing 결과만 남길지 정한다. 구버전 traffic이 많으면 log volume과 수집 비용도 version별로 측정한다.
- 민감 정보: 구버전 spec의 payload, 인증 header, 개인정보가 log에 남지 않는지 확인한다. 동결된 구버전의 masking 규칙이 현재 기준과 다를 수 있다.
- Supervision event: Child 시작(pid, artifact checksum), 종료(exit code/signal), restart 횟수, readiness 실패는 main이 log로 남긴다. 이 log가 없으면 구버전 장애의 원인 추적이 불가능하다.
- 순서와 시계: 두 process log의 시간 순서는 host clock 동기화를 전제한다. Millisecond 단위 순서가 필요하면 timestamp만으로 부족하고 trace/request ID로 묶어야 한다.
- Level 변경: 장애 시 구버전 log level을 올릴 수 있는가. 동결 artifact는 재시작 없이 level 변경이 불가능할 수 있으며, 그 경우 재시작 절차와 traffic 영향까지 운영 절차에 포함한다.

### 보안 패치와 동결의 충돌

동결된 artifact에는 언젠가 취약한 library가 생긴다. "절대 바꾸지 않는다"와 "패치한다"는 충돌하므로 정책을 사건 전에 정한다.

- 어떤 심각도에서 unfreeze하는가
- 누가 승인하는가
- Patch 후 contract test로 구버전 behavior가 유지됨을 어떻게 증명하는가
- Patch된 artifact를 새 frozen version으로 어떻게 재동결하는가

### 검증 방법

- Contract test: 구버전 spec의 요청/응답 쌍을 golden test로 고정해, routing과 proxy를 거쳐도 behavior가 같은지 확인한다.
- Traffic replay/shadow: 실제 구버전 요청을 재생해 응답을 비교한다. 개인정보가 포함되면 replay 자체의 sanitization이 필요하다.
- Kill test: 구버전 process를 죽여 restart/alert/health 보고가 동작하는지 확인한다.
- 부하 측정: 합산 memory, startup 시간, proxy latency overhead(p50/p99)를 기록한다.

## 경우에 따라 답이 달라진다

- 구버전 artifact 있음 + version 식별 가능 + version 수 적음 + DB 공유: frozen process + expand-and-contract migration.
- 구버전 artifact 있음 + DB 분리: frozen process, 가장 쉬운 경우.
- Infra 팀 사용 가능: 별도 deployment + front gateway routing이 더 깨끗하다.
- 구버전 artifact 없음: compatibility service를 만들어 동결하거나 adapter. 구버전 구현을 한 번은 해야 한다.
- Spec 차이가 field 수준: adapter 또는 content negotiation. 두 번째 process는 과잉이다.
- Spec 차이가 behavior 수준: frozen process 또는 compatibility service. 현재 코드 안의 behavior 분기는 영구 복잡도가 된다.
- Version이 많음(10개+): adapter + contract test + migration/sunset 프로그램. Process-per-version은 운영이 선형으로 는다.
- 구버전 traffic이 영구적: 영구적인 두 번째 API로 취급. 자체 deployment, SLO, 예산.
- Client가 기한 내 upgrade 가능: parallel change(expand-migrate-contract)와 날짜가 있는 sunset. 호환은 다리이지 거주지가 아니다.
- Version 식별 불가: 중단. 식별자 합의가 모든 설계에 선행한다.

결정 순서:

1. 요청/job 단위로 version을 식별할 수 있는가? 아니면 그것부터 고친다.
2. 구버전을 지원하는 artifact가 있는가? 없으면 compatibility를 한 번 만든다.
3. Version 수, traffic, 수명은? 적고 짧으면 frozen process, 많고 영구적이면 adapter나 영구 API.
4. Deployment의 어느 조각을 제어하는가? Infra 가능하면 별도 deployment, start script만 못 바꾸면 main이 child를 spawn하는 multi-process, package 내용물도 못 바꾸면 애플리케이션 내부 routing.
5. DB를 공유하는가? 공유하면 routing과 무관하게 expand-and-contract가 필수다.

## 헷갈리는 점

- "Frozen"의 의미가 두 가지다. "그 코드를 바꾸지 않기로 합의했다"면 multi-module로 충분하다. "그 artifact가 절대 변하면 안 된다"면 multi-process여야 한다. Spring 안에서 여러 port/context를 띄우는 방식도 classpath와 dependency version을 공유하므로 artifact 동결은 아니다.
- Multi-module은 구버전 코드를 보호하지만, dependency upgrade가 구버전을 깨뜨릴 수 있고 매 release 재검증 비용이 든다.
- Adapter는 수정 지점이 한 곳이지만, 구버전 behavior가 현재 코드의 모든 변경과 함께 회귀 위험을 진다.
- Gateway routing은 격리가 가장 좋지만, 조직 경계 때문에 불가능한 경우가 많다. 기술적으로 최선인 설계가 다른 팀 일정에 막히면, 우리가 제어하는 차선이 더 나을 수 있다.
- 동결은 유지보수 비용을 없애는 게 아니라 형태를 바꾼다. 코드 수정 비용이 supervision, resource, patch 정책 비용으로 이동한다.

## 다시 떠올리기

Q. Multi-module과 multi-process의 차이는?
A. Multi-module은 하나의 artifact/JVM 안에서 모듈 경계로 보호하는 것이고, 매 release마다 다시 compile·검증된다. Multi-process는 별도 artifact를 별도 JVM으로 실행해 byte 단위로 동결하는 것이다.

Q. Frozen process 방식에서 가장 먼저 확정해야 할 것은?
A. 요청이 version을 어떻게 식별하는가. 식별자가 없으면 routing 자체가 불가능하다.

Q. DB를 공유할 때 필수인 것은?
A. Expand-and-contract migration. 새 schema 변경이 구버전 query를 깨지 않아야 한다.

Q. Infra 변경이 없다는 것은 운영 책임이 없다는 뜻인가?
A. 아니다. Supervision, resource budget, health, logging, patch 정책이 애플리케이션 팀으로 이동한다.

Q. 구버전 artifact가 존재하지 않으면?
A. 누군가는 구버전 spec을 한 번 구현해야 한다. Compatibility service를 만들어 동결하거나 adapter를 둔다.

Q. Multi-process logging에서 가장 먼저 확인할 것은?
A. Infra collector가 무엇을 수집하는가. Main stdout만 수집하면 child log file은 보이지 않으므로 merge하거나 수집 위치를 맞춰야 한다. 그다음이 trace/request ID 전파와 동결된 구버전의 logging 설정 변경 가능 범위다.

Q. Start script가 infra 팀 소유라 바꿀 수 없으면?
A. Script는 main만 실행하게 두고, main이 구버전 process를 child로 spawn해 supervision까지 맡는다. 단, child exec 허용, package에 구버전 artifact 포함 가능, localhost bind 허용, 합산 resource limit, infra monitoring의 process 가정이라는 실행 환경 전제가 성립해야 한다.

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
