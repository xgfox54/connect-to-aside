# 통합 작업 실행

Connect to Aside 연결 하나에서 파일·명령·Aside 브라우저 단계를 순서대로 처리하는 기능. ChatGPT가 작업 단계를 지정하며 브리지는 기존 도구를 실행. 별도 Aside 에이전트나 모델 API 호출 없음.

## 도구

| 도구 | 동작 |
|---|---|
| `workflow_run` | 최대 25단계 실행, 최대 20초 동안 완료 대기 |
| `workflow_status` | 작업 번호로 단계 상태·결과 조회 |
| `workflow_cancel` | 후속 단계 중단, 해당 작업의 승인 대기 취소·실행 중 명령 종료 |

20초가 지나도 브리지 내부 실행 지속. 긴 작업은 같은 연결의 `workflow_status`로 결과 조회 필요. 다른 커넥터 호출이나 사용자 수동 재실행 불필요. 페이지를 읽은 뒤 새로운 판단이 필요한 작업은 ChatGPT의 후속 요청 필요.

각 단계는 기존 도구의 입력 검사·권한·파일 해시·브라우저 스냅샷 검사를 적용. 로컬 승인이 필요한 단계는 기존 관리 화면에서 승인 후 자동 진행. 실패·거절·불완전한 브라우저 일괄 조작은 이후 단계 중단. 이미 완료된 변경의 자동 복구 없음.

## 요청 예

등록한 프로젝트 번호를 `projectId`에 입력. 단계별 `clientRequestId`는 통합 실행기가 생성.

```json
{
  "clientRequestId": "unique-task-20261108",
  "steps": [
    {
      "id": "read",
      "tool": "file_read",
      "args": { "projectId": "registered-project-id", "path": "note.txt" }
    },
    {
      "id": "patch",
      "tool": "file_patch",
      "args": {
        "projectId": "registered-project-id",
        "path": "note.txt",
        "expectedSha256": { "$ref": { "step": "read", "path": ["sha256"] } },
        "newContent": "Updated text"
      }
    }
  ]
}
```

`$ref`는 이전 단계의 구조화 결과에서 지정한 필드를 선택. 문자열 보간·스크립트 실행 미지원. 앞으로 실행할 단계 참조, 상속 속성 참조, 통합 도구의 재귀 호출 차단. 브라우저 요소 번호는 실제 조회 결과를 확인한 뒤 사용.

## 기록·중단·제한

- 같은 요청 번호와 같은 계획은 기존 작업 반환. 다른 계획에 같은 번호 사용 시 거절.
- 프로그램 재시작 시 진행 중 작업은 `interrupted`로 표시. 자동 재실행 없음. 실제 결과 확인 후 남은 작업 요청 필요.
- 추가 기록 파일 `workflows.json`에는 요청·계획 해시와 단계 식별자·상태·오류 코드만 저장. 인자·파일 내용·명령 출력은 저장하지 않음. 기존 작업 영수증·승인 기록은 기존 동작 유지.
- 결과는 실행 중 메모리와 최근 완료 작업 40개에 보관. 재시작·메모리 정리 후에는 단계 메타데이터와 기존 `operation_status`로 확인. 캡처 이미지는 단계 결과의 `artifactId`로 조회.
- 요청 크기 256 KiB, 결과 크기 2 MiB, 동시 실행 8개, 작업 이력 3,000개 제한. 이력 한도 도달 시 새 작업 거절로 중복 실행 방지 유지.
- 대화형 입력과 상시 서버 명령은 기존 `command_start` 사용. 통합 실행 단계에서 `stdin`·`longRunning` 사용 차단.
- 취소 전에 전달된 브라우저 조작과 완료된 변경은 취소로 되돌릴 수 없음.
- 명령에는 Windows 실행에 필요한 환경변수만 기본 상속. 일반 실행 옵션은 `env`로 지정 가능. 인증·브리지 제어 환경변수 이름은 거절. 명령은 기존과 같이 사용자 계정으로 실행되며 운영체제 샌드박스는 아님.
- 통합 작업 실행 중 자동 업데이트 설치 대기.

## 관리 화면

웹 관리 페이지의 ‘통합 작업’에서 완료 단계 수·승인 대기·실패·재시작 중단 확인. Windows 프로그램에 같은 관리 페이지 안내 표시. 기존 KOREA MONITOR 기반 색상·패널 적용 유지.

## 검증 명령

```text
npm run build
npm test
node scripts/e2e-workflow.mjs
node scripts/verify-aside-update.mjs
powershell -File packaging/tests/Test-Windows.ps1
```

실제 브라우저 시험은 실행 중인 Aside 필요. 시험 쓰기는 임시 `test-workspace`에 한정.
