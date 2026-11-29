# 한성가록 작업 설명서 (사용자용)

Claude와 이 게임을 개발할 때 보는 안내입니다.

## 1. 새 대화 시작
1. Claude Code에서 `game2` 저장소를 선택해 새 대화를 엽니다.
2. 모델은 Opus로 둡니다. 구현은 Claude가 알아서 Sonnet 에이전트에 맡깁니다.
3. 첫 메시지는 이것만 보내면 됩니다.

```
이어서 해줘
```

Claude가 `docs/PROGRESS.md`의 "다음 작업"을 읽고 시작합니다.

## 2. 새 대화를 여는 때
- Claude가 "새 대화를 열어 주세요"라고 할 때 (작업 묶음 하나가 끝난 시점)
- 한 대화에서 오류 수정이 여러 번 반복돼 길어졌을 때
- 다음 단계로 넘어갈 때

대화가 길어질수록 같은 요청에도 사용량이 커집니다.

## 3. 작업이 끝난 뒤 반영
Claude는 작업 브랜치(`claude/...`)에 올립니다. `main`에 반영하려면:
1. "풀 리퀘스트 만들어줘"라고 말합니다.
2. GitHub에서 풀 리퀘스트를 열어 **Merge** 버튼을 누릅니다.

병합하지 않으면 다음 대화가 최신 진행표를 못 읽을 수 있습니다.

## 4. 문서 위치
| 파일 | 내용 |
| --- | --- |
| `docs/PLAN.md` | 전체 개발 계획 요약 (단계와 완료 기준) |
| `docs/PROGRESS.md` | 진행표와 다음 작업 |
| `docs/GUIDE.md` | 이 설명서 |
| `CLAUDE.md` | Claude가 매번 읽는 규칙. 직접 고칠 일은 거의 없습니다 |

전체 계획서 원문: https://claude.ai/artifact/FdgRQsV5uiJoQrgHvHFm8d

## 5. 모델 배분
| 작업 | 모델 |
| --- | --- |
| 설계, 구조 변경, 결과 검토 | Opus (대화 모델) |
| 구현, 테스트 수정 | Sonnet (`implementer` 에이전트) |
| 문서 갱신 | Haiku (`doc-writer` 에이전트) |

## 6. 문제가 생겼을 때
| 증상 | 할 말 / 할 일 |
| --- | --- |
| 새 대화가 "무슨 작업인지 모르겠다"고 함 | 작업 브랜치가 `main`에 병합됐는지 확인. 안 됐으면 "`claude/repository-status-check-xwnyfn` 브랜치 체크아웃하고 이어서 해줘" |
| 푸시 실패 (403) | https://claude.ai/connect-github 에서 GitHub 다시 연결 후 "푸시해줘" |
| 게임을 직접 해보고 싶음 | GitHub Pages에서 `main` 루트를 배포하거나, PC에서 `python3 -m http.server` 실행 후 `http://localhost:8000` 접속 |
| 방향을 바꾸고 싶음 | "PLAN.md의 ○단계를 이렇게 바꿔줘"라고 말하면 계획 문서부터 고칩니다 |
