---
title: "Frozen Version Process Isolation"
date: "2026-12-25T16:27:48+09:00"
---

# Frozen Version Process Isolation

- Status: seed
- Added: 2026-12-25
- Source month: 2026-12

## 한 줄 요약

구버전 API spec을 계속 지원해야 할 때의 선택지는 adapter, multi-module, compatibility service, 별도 deployment, frozen process 등으로 나뉘며, 어느 것이 적절한지는 **version 식별, artifact 존재, deployment 제어권, 데이터 공유, 수명, 운영 책임 같은 전제 조건이 상황마다 어떻게 다른가**에 따라 결정된다. 이 글은 특정 사례의 결론이 아니라, 적절한 해법을 고르기 위해 먼저 확정해야 할 concern과 판단 지점을 정리한 것이다.

## 왜 중요한가

Backward compatibility 요구는 보통 "구버전도 지원해달라"는 한 문장으로 오지만, 실제로는 서로 다른 비용을 가진 선택지들의 집합이다.

- Adapter layer: 현재 코드베이스 안에 구버전 변환 로직이 영구히 산다. 수정은 한 곳에서 끝나지만, 구버전 behavior가 현재 코드의 모든 release와 함께 다시 검증된다.
- Multi-module: 모듈 경계로 구버전 코드를 보호하지만, 하나의 artifact/runtime 안에서 현재 dependency로 다시 compile되고 다시 검증된다. "바꾸지 않기로 합의"한 동결이지 artifact 동결이 아니다.
- 별도 deployment + gateway routing: 격리는 가장 깨끗하고 독립 배포가 가능하지만, port, route, deployment target을 누가 만들 수 있는지가 조직 경계에 걸린다.
- Compatibility service: 구버전 spec을 현재 spec으로 번역하는 작은 서비스를 한 번 만들어 동결한다. 구버전 artifact가 없을 때의 선택지다.
- Frozen process: 구버전 artifact를 별도 process로 실행해 byte 단위로 동결한다. 대신 supervision, resource, health, logging 같은 운영 책임이 이동한다.

핵심 질문은 "어떤 architecture가 가장 좋은가"가 아니라 **"이 상황에서는 어떤 전제가 성립하고, 누가 만들고, 누가 운영하고, 구버전이 얼마나 오래 사는가"**다. 같은 요구라도 전제가 다르면 정답이 달라진다.

## 핵심 개념

- frozen artifact vs frozen code agreement
- process isolation vs module isolation vs deployment isolation
- version routing identity
- mapping table과 unknown value 정책
- expand-and-contract (parallel change)
- strangler fig
- contract test
- process supervision
- readiness vs liveness
- blast radius
- ownership boundary
- sunset condition
- unfreeze policy

## 가능한 상황의 형태

같은 "구버전 지원" 요구라도 상황의 형태가 다르면 해법이 달라진다. 아래 차원들의 조합이 상황을 만든다.

### Version 구조의 형태

- 단일 구버전: 현재 version과 바로 이전 version만 공존. 가장 단순하다.
- 다단계 점진 version: 여러 세대의 spec이 동시에 살아 있다. 오래된 것일수록 traffic이 적고, 제거 순서가 설계의 일부가 된다.
- Tenant별 version: Client/tenant마다 spec version이 다르다. Version 식별이 tenant 식별과 결합된다.
- 지역/조직별 version: 지역이나 조직 단위로 spec이 갈린다. Mapping이 조직 구조를 따라간다.
- 환경별 version: Client 쪽 환경 수와 우리 쪽 환경 수가 다르다. 환경 대응표가 필요하다.
- 무기한 공존: 구버전이 사라질 계획이 없다. 임시 호환이 아니라 영구 API 문제다.

### Spec 차이의 형태

- Additive: Field 추가, optional 확장. 보통 같은 endpoint에서 흡수 가능하다.
- Format: 이름, 타입, 인코딩, 날짜/금액 표현의 차이. 변환 layer로 해결되는 경우가 많다.
- Error semantics: Error code 체계, 실패 표현 방식의 차이. 변환 가능하지만 client가 error에 의존하면 contract test가 중요해진다.
- Auth: 인증 방식이나 권한 규칙의 차이. 변환으로 해결되지 않는 경우가 많고 보안 검토가 필요하다.
- Behavior: 업무 규칙, 상태 전이, 계산 방식의 차이. 격리가 값을 하는 영역이다.
- Protocol: 동기/비동기, streaming, callback 방식의 차이. Routing 단위 자체가 달라진다.

### 운영 형태

- Artifact 있음/없음, 재현 가능/불가
- Deployment 제어권 전부/일부/없음
- DB 공유/분리, schema 변경 소유자와 lead time
- 구버전 traffic 규모와 추세(감소/유지/증가)
- 테스트 환경에서 구버전을 재현 가능/불가

## Client와 함께 확정하는 과정

Version 식별과 수명은 우리 혼자 정할 수 없다. Client(와 그 dev team, consultant 등 결정권자)와 함께 아래를 확정하는 과정 자체가 설계의 일부다.

1. **Version inventory**: 살아 있는 spec version 목록과 각 version을 쓰는 client/group 목록. Spec 문서나 실제 요청/응답 예시가 각 version마다 있는가.
2. **식별자 합의**: 요청이 version을 어떻게 알리는가. 이미 존재하는 식별자(header, client ID 등)를 쓸 수 있는가, 새 식별자를 합의해야 하는가. 식별자를 검증할 수 있는가, 신뢰해야 하는가.
3. **Mapping의 source of truth**: 식별자에서 spec version으로의 mapping을 누가 공급하고 누가 유지하는가. 기존 mapping에 spec 정보가 없다면 어디에, 누가 추가하는가.
4. **Unknown 정책**: Mapping에 없는 식별자의 처리(거부와 error 계약, 또는 기본 version)와, 그 경우 client가 취할 조치.
5. **비동기·stateful 경로**: Batch, callback, webhook, session, streaming에서 version 정보가 어떻게 유지되는가.
6. **테스트 대응**: Client 쪽 환경/group과 우리 쪽 테스트 환경의 대응. 구버전 요청을 production 전에 검증할 경로가 있는가.
7. **수명과 migration**: 각 version이 언제 사라지는가, 수렴 계획이 있는가, 제거 조건과 결정권자는 누구인가. 계획이 없다면 영구 지원으로 명시한다.
8. **합의 기록**: 위 결과를 version matrix(식별자 × spec version × 환경 × 수명)로 기록하고 양쪽이 확인한다. 이 matrix가 없으면 routing 구현의 입력이 없는 것이다.

이 과정에서 답이 나오지 않는 항목은 가정이 아니라 미결정으로 기록한다. 미결정 항목이 해법 선택을 막는지, 아니면 해법을 정한 뒤에도 확정할 수 있는지를 구분한다.

## 해법을 정하기 전에 확정할 것

아래 항목은 해법 선택의 입력이다. 각 항목의 답이 상황마다 다르므로, 답을 확정하지 않은 채 architecture부터 고르면 전제가 바뀔 때 설계 전체가 무너진다.

### 1. Version을 어떻게 식별하는가

요청이 어느 spec version인지 서버가 알 수 있어야 routing이 가능하다.

- 식별자 후보: URL path, header, client ID, tenant/group ID, certificate, source address 등. 어떤 식별자가 이미 존재하고, 어떤 것을 새로 합의해야 하는가.
- 식별자를 검증할 수 있는가, client가 보낸 값을 신뢰해야 하는가. 검증할 수 없다면 잘못된 식별자가 잘못된 version으로 routing되는 실패를 어떻게 감지하는가.
- 식별자가 인증과 연결되는가. Client가 식별자 하나로 다른 version이나 다른 tenant를 사칭할 수 있으면 routing이 권한 우회 경로가 된다.
- Mapping이 필요한 경우: 식별자에서 spec version으로의 mapping은 어디에 있는가(설정, DB, 코드). 기존 mapping에 spec 정보가 없다면 누가 그 값을 공급하고, 어디에 추가하는가. Schema 변경이 필요한가, 기존 field로 도출할 수 있는가.
- Unknown 값 정책: mapping에 없는 식별자가 오면 거부하는가, 기본 version으로 보내는가. 거부한다면 client가 조치할 수 있는 error message와 error code를 어떻게 설계하는가. 기본값으로 보내면 잘못된 요청이 조용히 잘못 처리될 위험을 어떻게 감지하는가.
- 비동기 경로(batch, callback, webhook, queue)는 요청 header를 잃을 수 있다. Version 정보가 job/callback metadata에 함께 다니는가.
- Stateful session, WebSocket, streaming은 request 단위 routing으로 부족할 수 있다. 연결 단위 stickiness가 필요한가.

### 2. 구버전을 지원하는 artifact가 존재하는가

- 존재하고 실행 가능하다: frozen process의 이상적인 경우.
- 존재하지만 실행 환경이 사라졌다: 구버전 runtime, OS library, 설정 형식이 현재 환경에서 동작하는지 검증이 필요하다. Artifact 동결은 runtime 동결을 보장하지 않는다.
- 존재하지 않는다: 누군가는 구버전 spec을 한 번은 구현해야 한다. Compatibility service를 만들어 동결하거나 adapter를 두는 선택지만 남는다.
- Artifact를 다시 만들 수 있는가: 과거 commit에서 build가 재현되는가, build 산출물이 보관되어 있는가, 누가 어떤 경로로 가져오는가.
- 내부 설정의 유효성: Artifact 안에 설정이 포함된 경우, 그 값(endpoint, credential, logging 경로 등)이 현재도 유효한가. 외부 설정이나 system property로 override할 수 있는가, 없는가.
- 부분 변경의 허용 범위: Application code는 그대로 두고 logging 설정 같은 비기능 설정만 바꾸는 것이 허용되는가. 허용된다면 수동으로 artifact를 수정하는 방식과, 과거 commit에서 branch해 CI로 다시 build하는 방식 중 어느 쪽이 provenance를 지키는가.

#### 구버전 artifact를 다시 만드는 방법

대부분의 팀은 git 이력에서 구버전 artifact를 다시 만들 수 있다. 방법은 여러 가지이며, 각각 전제가 다르다.

- **보관된 artifact 사용**: 과거 build 산출물이 artifact storage에 남아 있으면 그대로 쓴다. 가장 강한 동결이지만, 보관 기간과 무결성(checksum) 확인이 전제다.
- **과거 commit에서 branch**: 구버전 spec에 해당하는 commit을 git log에서 찾고, 그 commit에서 branch를 만들어 CI가 build한다. Logging 설정 같은 비기능 변경만 얹는 것도 이 branch에서 하면 review와 provenance가 남는다.
- **Tag 기반 build**: Release tag가 있으면 그 tag를 checkout해 build한다. Tag가 실제 배포본과 일치하는지가 전제다.
- **CI 수동 실행(workflow_dispatch 등)**: CI가 branch/tag/commit ref를 지정해 수동 실행을 지원하면, 별도 branch 없이 특정 commit을 build할 수 있다. 단, workflow 정의 자체가 그 commit 시점의 것인지 현재 것인지에 따라 결과가 달라진다.

재build의 함정:

- **CI 정의의 시대 차이**: 과거 commit의 workflow는 지금은 지원 종료된 action version, runner image, secret 이름을 참조할 수 있다. 반대로 현재 workflow로 과거 code를 build하면 build 방식이 달라져 산출물이 원본과 다를 수 있다.
- **Dependency 가용성**: 과거 version의 library가 repository에서 사라졌거나, 사내 repository 정책이 바뀌었을 수 있다.
- **Runtime version**: 과거 code가 요구하는 JDK/runtime version이 현재 build 환경에 있는가.
- **Artifact 이름 충돌**: 재build한 구버전 artifact가 최신 artifact와 같은 이름/경로로 upload되어 덮어쓰지 않는가. Version이 구분되는 이름과 보관 위치가 필요하다.
- **재현성 검증**: 재build 산출물이 원본과 behavior가 같은지 contract test로 확인한다. Byte 단위 일치는 보통 기대할 수 없으므로, 동결의 기준이 byte인지 behavior인지를 명시한다.
- **설정 유효성**: Artifact 내부 설정이 현재 환경에서도 유효한지, override 가능한지를 함께 확인한다.

### 3. Deployment의 어느 조각을 누가 제어하는가

제어권은 한 덩어리가 아니다. Start script, deployment package 내용물, container manifest, process 실행 정책, gateway route가 각각 다른 소유자일 수 있다.

- Start script를 바꿀 수 있는가. 바꿀 수 없다면, main application이 child process를 spawn하고 supervision까지 맡는 변형이 가능한가.
- Deployment package에 artifact를 추가할 수 있는가. 하나의 artifact만 허용된다면, 구버전 artifact를 안에 embed해 runtime에 추출하는 방식까지 검토할 것인가, 그 복잡도를 감수할 가치가 있는가.
- 별도 directory, 별도 port(localhost 포함), 별도 deployment를 만들 수 있는가. 각각 누구의 작업이고 lead time은 얼마인가.
- Child process 실행이 허용되는가. 보안 정책, process 수 제한, 실행 권한이 이를 막지 않는가.
- 환경 매핑: 우리 쪽 환경(dev/stg/prd 등)과 client 쪽 group/version이 어떻게 대응하는가. 구버전 process는 어느 환경에 떠야 하는가.
- 변경 빈도와 절차: 구버전 artifact 변경이 필요할 때(보안 패치, 설정 수정) 어떤 절차와 lead time을 거치는가. 변경이 비싸면 변경을 batch로 묶어야 한다.

조직 경계는 기술적 우열보다 먼저 답을 정하는 경우가 많다. 기술적으로 최선인 설계가 다른 팀 일정에 막히면, 우리가 제어하는 차선이 더 나을 수 있다. 반대로, 우회 설계의 복잡도가 크다면 조직 협의를 먼저 시도하는 것이 더 싼 해법일 수 있다.

### 4. 데이터를 공유하는가

- DB 공유: routing 방식과 무관하게 expand-and-contract migration이 필수다. 동결된 코드와 진화하는 schema의 조합이 가장 흔한 파손 경로다. Column rename/drop은 한 번에 하지 않고 추가 → 전환 → 제거의 단계를 거친다.
- Schema 변경의 소유자와 lead time: Schema를 누가 바꾸고, 한 번의 변경에 며칠이 걸리는가. 단계가 여러 개인 migration은 그만큼의 lead time을 곱해서 계산해야 한다.
- DB 분리: schema coupling이 사라져 가장 쉬운 경우다.
- 공유 cache, queue, file storage도 같은 질문을 받는다. 구버전이 쓰는 key format, message format이 바뀌면 동결된 process가 깨진다.
- 양쪽이 같은 데이터를 쓰면 동시성 규칙도 필요하다. 구버전의 transaction 경계와 현재 버전의 invariant가 충돌할 수 있다.
- Log를 DB에 남기는 경우, log table schema가 구버전 시대와 달라졌는지 확인한다. 구버전은 옛 column 집합으로 insert한다.

### 5. 규모와 수명

- 살아 있는 version 수: 적으면 process-per-version이 단순하다. 많으면 supervision, memory, patch 비용이 선형으로 늘어 adapter + contract test + sunset 프로그램이 나을 수 있다.
- 구버전 traffic 규모: 작고 줄어드는 traffic과 크고 영구적인 traffic은 다른 설계다. 영구적이면 "임시 호환"이 아니라 영구적인 두 번째 API로 취급하고 SLO와 예산을 따로 잡아야 한다.
- 수명과 sunset: 모든 client가 결국 최신 spec으로 수렴하는가, 구버전이 영구히 남는가. 제거 조건(traffic 0 지속 기간, migration 완료 등)과 제거 결정권자를 처음에 합의했는가. 없으면 호환 장치는 영원히 쌓인다.
- Spec 차이의 깊이: field 추가/rename/default 수준이면 adapter나 content negotiation으로 충분할 수 있다. Behavior(업무 규칙, 인증 방식, error semantics, 상태 전이) 수준이면 격리가 값을 한다.
- 결정권자: 수명과 migration 일정은 누구와 합의해야 하는가(client, consultant, 내부 조직). 그 합의가 없으면 어떤 해법도 임시인지 영구인지 알 수 없다.

### 6. 운영 책임은 누구에게 이동하는가

호환 장치를 만드는 것과 운영하는 것은 다른 비용이다.

- Supervision: 구버전 process가 죽으면 누가 restart하고 누가 alert를 받는가. Main health가 green인데 구버전만 죽어 있는 상태가 가장 나쁜 실패 모드다. Health 보고가 구버전 상태를 포함하는가.
- Resource budget: 여러 process가 기존 memory/CPU limit을 나눠 쓴다. 합산 사용량을 부하 상태에서 측정했는가. Limit에 닿으면 어떤 process가 먼저 죽는가(OOM kill 범위), CPU throttling이 전체를 함께 느리게 하는가.
- Graceful shutdown: 배포/종료 시 모든 process가 in-flight 요청을 drain하는가. 종료 signal이 누구에게 전달되고 grace period는 얼마인가. 고아 process가 port를 잡고 남아 다음 배포를 막지 않는가.
- Rollback: 한쪽만 rollback할 수 있는가. Version pairing(main과 구버전의 조합)이 명시적으로 관리되는가.
- Artifact provenance: 동결된 artifact의 checksum을 기록해 "변하지 않았음"을 검증할 수 있는가.

### 7. Logging

Multi-process에서 logging은 부수 사항이 아니라 설계 항목이다. 특히 동결된 구버전은 logging 설정조차 바꿀 수 없을 수 있다.

- 수집 경로: Log collector가 무엇을 수집하는가(stdout, 특정 file, journald 등). 수집되지 않는 위치에 쓰는 log는 없는 log와 같다.
- 같은 file 공유의 위험: 두 process가 같은 log file에 쓰면 line interleaving이 생긴다. 작은 event는 보통 완전한 line으로 섞이지만 보장되지는 않으며, 큰 stack trace는 중간에 다른 process의 line이 끼어들 수 있다.
- Rolling appender의 race: Daily/size rolling을 두 process가 공유하면 rollover 시점에 rename/compress/delete를 두고 경쟁한다. Size 기반 rolling은 시점 예측도 어렵다. 이는 드문 edge case가 아니라 매 rollover마다 일어나는 scheduled race다.
- 분리 방법: 별도 directory, 별도 file 경로 override, 외부 logging 설정 지정, 구버전 artifact의 logging 설정만 변경해 재build — 상황마다 가능한 방법이 다르다. Hard-coded된 설정은 override를 막을 수 있다.
- Pipe deadlock: Child 출력을 pipe로 받으면서 drain하지 않으면 pipe buffer가 차서 child가 block된다.
- 상관관계: Timestamp(timezone 포함), level, service/version, pid, trace ID, request ID 같은 공통 field와, process 사이 trace/request ID 전파가 있어야 한 요청을 따라갈 수 있다.
- 중복과 민감 정보: Proxy와 child가 같은 error를 각각 남기면 중복 집계된다. 구버전 spec의 payload나 credential이 옛 masking 규칙으로 log에 남지 않는지 확인한다.
- Supervision event: Child 시작/종료/restart/readiness 실패를 누가 log로 남기는가. 이 log가 없으면 구버전 장애 원인 추적이 불가능하다.
- Level 변경: 장애 시 구버전 log level을 올릴 수 있는가, 재시작이 필요한가.

### 8. 보안 패치와 동결의 충돌

동결된 artifact에는 언젠가 취약한 library가 생긴다. "절대 바꾸지 않는다"와 "패치한다"는 충돌하므로 정책을 사건 전에 정한다.

- 어떤 심각도에서 unfreeze하는가
- 누가 승인하는가
- Patch 후 contract test로 구버전 behavior 유지를 어떻게 증명하는가
- Patch된 artifact를 새 frozen version으로 어떻게 재동결하는가
- Patch 작업 자체의 비용(chore)을 누가 지는가

### 9. 검증과 테스트 환경

- Contract test: 구버전 spec의 요청/응답 쌍을 golden test로 고정해 routing을 거쳐도 behavior가 같은지 확인하는가.
- Traffic replay/shadow: 실제 구버전 요청을 재생해 비교할 수 있는가. 개인정보가 포함되면 replay 자체의 sanitization이 필요하다.
- Kill test: 구버전 process를 죽여 restart/alert/health 보고가 동작하는지 확인했는가.
- 테스트 환경 대응: 내부 테스트, client 테스트, production 환경 각각에 구버전 장치가 필요한가. Production에서만 동작하는 호환 장치는 검증되지 않은 장치다.
- 부하 측정: 합산 resource, startup 시간, proxy latency overhead를 기록했는가.

## 경우에 따라 답이 달라진다

- 구버전 artifact 있음 + version 식별 가능 + version 수 적음: frozen process가 단순하다. DB를 공유하면 expand-and-contract가 함께 필요하다.
- 구버전 artifact 있음 + DB 분리: frozen process, 가장 쉬운 경우.
- 별도 deployment가 조직적으로 가능: gateway routing이 가장 깨끗한 격리를 준다.
- 구버전 artifact 없음: compatibility service를 만들어 동결하거나 adapter. 구버전 구현을 한 번은 해야 한다.
- Spec 차이가 field 수준: adapter 또는 content negotiation. 두 번째 process는 과잉일 수 있다.
- Spec 차이가 behavior 수준: frozen process 또는 compatibility service. 현재 코드 안의 behavior 분기는 영구 복잡도가 된다.
- Version이 많음: adapter + contract test + migration/sunset 프로그램. Process-per-version은 운영이 선형으로 는다.
- 구버전 traffic이 영구적: 영구적인 두 번째 API로 취급. 자체 deployment, SLO, 예산.
- Client가 기한 내 upgrade 가능: parallel change(expand-migrate-contract)와 날짜가 있는 sunset. 호환은 다리이지 거주지가 아니다.
- Version 식별 불가: 중단. 식별자 합의가 모든 설계에 선행한다.
- Deployment 제어권이 없음: 애플리케이션 내부 해법(multi-module, adapter)이 유일한 선택지다. 제어권이 일부만 있으면 그 조각이 설계를 정한다.

결정 순서:

1. 요청/job 단위로 version을 식별할 수 있는가? 아니면 그것부터 합의한다.
2. 구버전을 지원하는 artifact가 있는가? 없으면 compatibility를 한 번 만든다.
3. Version 수, traffic, 수명은? 적고 짧으면 frozen process, 많고 영구적이면 adapter나 영구 API.
4. Deployment의 어느 조각을 제어하는가? 그 답이 가능한 해법의 집합을 정한다.
5. DB를 공유하는가? 공유하면 routing과 무관하게 expand-and-contract와 schema 변경 lead time이 설계에 들어간다.
6. 운영, logging, patch, 테스트 책임을 누가 지는가? 답이 없는 해법은 완성된 해법이 아니다.

## 헷갈리는 점

- "Frozen"의 의미가 두 가지다. "그 코드를 바꾸지 않기로 합의했다"면 multi-module로 충분하다. "그 artifact가 절대 변하면 안 된다"면 process 격리가 필요하다. 한 runtime 안에서 여러 context/port를 띄우는 방식도 dependency를 공유하므로 artifact 동결은 아니다.
- Multi-module은 구버전 코드를 보호하지만, dependency upgrade가 구버전을 깨뜨릴 수 있고 매 release 재검증 비용이 든다.
- Adapter는 수정 지점이 한 곳이지만, 구버전 behavior가 현재 코드의 모든 변경과 함께 회귀 위험을 진다.
- 동결은 유지보수 비용을 없애는 게 아니라 형태를 바꾼다. 코드 수정 비용이 supervision, resource, logging, patch 정책 비용으로 이동한다.
- 특정 상황에서 도출된 결론을 다른 상황에 그대로 옮기면 안 된다. 전제 조건의 답이 다르면 같은 요구에도 다른 해법이 맞다.

## 다시 떠올리기

Q. Multi-module과 multi-process의 차이는?
A. Multi-module은 하나의 artifact/runtime 안에서 모듈 경계로 보호하는 것이고, 매 release마다 다시 compile·검증된다. Multi-process는 별도 artifact를 별도 process로 실행해 byte 단위로 동결하는 것이다.

Q. 해법을 고르기 전에 가장 먼저 확정해야 할 것은?
A. 요청이 version을 어떻게 식별하는가, 그리고 구버전 artifact가 존재하는가. 둘 중 하나라도 답이 없으면 설계가 아니라 합의가 먼저다.

Q. DB를 공유할 때 필수인 것은?
A. Expand-and-contract migration과 schema 변경 lead time 계산. 새 schema 변경이 구버전 query를 깨지 않아야 한다.

Q. 두 process가 같은 rolling log file을 공유하면?
A. Line interleaving은 보통 완전한 line으로 섞이지만 보장되지 않고, rollover 시점의 rename/compress 경쟁은 매번 일어나는 race다. File을 분리하는 것이 원칙이다.

Q. Infra 변경이 없다는 것은 운영 책임이 없다는 뜻인가?
A. 아니다. Supervision, resource, health, logging, patch 정책이 애플리케이션 쪽으로 이동한다.

## Related

- [Deployment Convergence and Isolation](deployment-convergence-and-isolation.md)
- [Infrastructure State Boundaries](infrastructure-state-boundaries.md)
- [Progressive Delivery for Foundational Platforms](progressive-delivery-for-foundational-platforms.md)

## Sources

- Martin Fowler, *Strangler Fig Application*
  https://martinfowler.com/bliki/StranglerFigApplication.html
- Danilo Sato / Martin Fowler, *Parallel Change*
  https://www.martinfowler.com/bliki/ParallelChange.html
- 일반화된 설계 논의에서 도출한 패턴 메모. 특정 조직이나 시스템의 사례를 기술하지 않으며, 실제 prototype 검증은 아직 수행하지 않았다.
