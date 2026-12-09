# 한성가록 아트

2026-12-09 기준 **전체 101종 중 58종의 제작 파일이 준비되었습니다.** 핵심 43종(물품 21·초상 8·사업장 14)에 텍스처 7종과 이벤트 카드 8종을 더했습니다. 미제작은 43종이며 **제작, 수치·시각검수, 사용자 승인, 게임 연결을 구분**해 기록합니다.

## 폴더와 규격

| 종류 | 수량 | 네이티브 파일 | 표시용 파일 | 상태·안내 |
| --- | ---: | --- | --- | --- |
| [물품](items/README.md) | 21 | 128×128 indexed PNG, 256색 이하 | 1024×1024, 정확한 8배, 투명 | 기존 20종 승인·검토 상태 보존; 쌀은 원본 스타일 승인·새 내보내기 검토 대기 |
| [인물 초상](portraits/README.md) | 8 | 208×156 indexed PNG | 1456×1092, 7배, 크림색 #F1E5CF | 사용자 확정 8종 |
| [사업장](shops/README.md) | 14 | 384×256 indexed PNG, 256색 이하 | 1536×1024, 정확한 4배, 불투명 | 한지 공방1 원본 스타일 승인·새 내보내기 검토 대기; 신규 13종 검토 대기 |
| [텍스처](tex/README.md) | 7 | 256×256 indexed PNG, 256색 이하 | 1024×1024, 정확한 4배, 불투명 | 사용자 검토 대기; 수치·3×3 반복·한지 가독성 제작 검수 통과; 게임 미연결 |
| [이벤트 카드](cards/README.md) | 8 | 384×192 indexed PNG, 256색 이하 | 1536×768, 정확한 4배, 불투명·2:1 | 사용자 검토 대기; 수치·384×192/192×96 제작 시각검수 통과; 삽화 UI 미연결 |

- [제작된 58종 전체 경로·규격·해시·승인 상태·참고](ASSETS.json)
- [기존 핵심 43종 목록](CORE-ASSETS.json)
- [물품 21종 비교판](items/preview-all.webp)
- [사업장 성장 단계 개요](shops/preview-growth.webp)
- [텍스처 7종 비교판](tex/preview-all.webp)
- [텍스처 반복·가독성 검수](tex/verification.json)
- [이벤트 카드 8종 비교판](cards/preview-all.webp)
- [이벤트 카드 수치·정적 시각검수](cards/verification.json)

기존 승인 쌀·한지 공방 원본은 보존했으며 고정 격자 내보내기의 검토 상태는 그대로 유지합니다. 텍스처 7종과 이벤트 카드 8종도 파일 준비를 사용자 승인으로 간주하지 않습니다.

## 게임 연결 현황 — PR106 반영

`art.mjs`의 `itemArt`, `portraitSrc`, `shopArt`, `originHeadPortrait`를 통해 물품·인물·사업장 이미지를 게임 UI에 연결했습니다. 물품은 시장 카드·공방 칸·짐·떠오름·이벤트 카드, 초상은 출신·성별 가주 및 얼굴 칸, 사업장은 짓기 카드·개선 단계 머리·출신 카드에 적용합니다. 네이티브 PNG를 `image-rendering: pixelated`로 표시하며, 이미지가 없으면 기존 선 아이콘·webp로 돌아갑니다.

**고용 후보의 `elder`·`maid` 초상 일부 매핑은 남아 있습니다.** 텍스처 7종은 이번에 파일과 반복 검수만 준비하며 **UI 배경·3D 재질 연결은 후속 작업**입니다. 실제 UV·반복 배율·장면 대비는 연결 단계에서 확인합니다.


이벤트 카드 8종은 아직 삽화 UI에 연결하지 않았습니다. 현재 `event-card.js`·`dusk-card.js`·`unlock-card.js`에 삽화칸이 없으며, 관찰된 대화상자 폭 `min(380px, 92vw)`만으로 이미지 크롭 규칙을 확정하지 않습니다. 384×192·192×96 비교는 제작 검수용입니다.

기존 CORE 목록의 43개 자산 객체는 과거 기록을 그대로 보존했습니다. 그 안의 과거 `not_performed` 필드보다 상위 `integration_update`와 새 전체 목록의 현재 연결 상태를 기준으로 판단합니다. 승인 상태·파일 해시는 바꾸지 않았습니다.

## 다음 제작: 개선 아이콘 27종

모든 파일은 `art/upgrades/`에 저장하며 원문 업종 키·한글 이름·공백을 유지합니다. 정확한 27개 경로는 [전체 목록의 next_phase](ASSETS.json)에 기록했습니다.

| 업종 | 수량 | 파일명 |
| --- | ---: | --- |
| 한지 공방 | 9 | `paperShop-발틀 개량.png`, `paperShop-창고 확장.png`, `paperShop-판매칸.png`, `paperShop-작업대 추가.png`, `paperShop-발틀 하나 더.png`, `paperShop-큰 창고.png`, `paperShop-능화판.png`, `paperShop-큰 판매대.png`, `paperShop-작업대 하나 더.png` |
| 술도가 | 9 | `brewery-누룩방.png`, `brewery-독 창고.png`, `brewery-술청.png`, `brewery-큰 술독.png`, `brewery-누룩방 하나 더.png`, `brewery-큰 독 창고.png`, `brewery-소줏고리.png`, `brewery-큰 술청.png`, `brewery-술독 하나 더.png` |
| 떡집 | 9 | `riceCake-큰 시루.png`, `riceCake-쌀 광.png`, `riceCake-떡 판매대.png`, `riceCake-떡판 추가.png`, `riceCake-시루 하나 더.png`, `riceCake-큰 쌀 광.png`, `riceCake-약과판.png`, `riceCake-큰 판매대.png`, `riceCake-떡판 하나 더.png` |

남은 제작 범위는 개선 아이콘 27종, 3D 제작 참고 시트 9종, 후순위 물품 7종으로 **총 43종**입니다.
