# THIRD_PARTY_NOTICES

배포본에 포함된 구성요소:

| 구성요소 | 버전 | 라이선스 | 파일 |
|---|---|---|---|
| Node.js 런타임 (node.exe, OpenJS Foundation 서명) | 패키지 생성에 사용한 런타임. 포함된 node.exe --version으로 확인 | MIT 외 (포함 구성요소별) | licenses/node-LICENSE.txt |
| @modelcontextprotocol/sdk | 1.32.1 | MIT | licenses/mcp-sdk-LICENSE.txt |
| express | 5.2.1 | MIT | app/node_modules/express/LICENSE |
| zod | 4.6.7 | MIT | app/node_modules/zod/LICENSE |
| 기타 전이 의존성 | licenses/npm-dependencies.tsv 참조 | 각 패키지 LICENSE | app/node_modules/*/LICENSE |

포함하지 않는 구성요소: Aside Browser/CLI(사용자가 공식 설치본 사용), cloudflared(사용자 설치본 사용), OpenAI tunnel-client(공식 배포처에서 설치).

GPT-chat connect의 소스나 파일은 재사용하지 않았습니다.
