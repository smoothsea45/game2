# 한성가록 · 핵심 물품 20종

승인된 쌀 시안의 1990년대 RTS 화풍을 기준으로 제작한 신규 물품 20종입니다. 현재 상태는 **사용자 검토 대기**입니다.

## 파일 규격

- `*.png`: 1024×1024 투명 PNG.
- `source/*-native-128x128.png`: 128×128 indexed PNG, 각 파일 256색 이하.
- 확대본은 네이티브 RGBA 픽셀을 가로·세로로 각각 8번 반복한 파일입니다. 보간으로 새 색을 만들지 않습니다.
- 원화 생성 후 고정 격자로 내보냈으며, 개별 도트를 모두 수작업으로 그렸다는 의미는 아닙니다.

## 검토 자료

- [전체 비교판](preview.png)
- [64px 실제 크기 비교판](review/preview-64.png)
- [파일 목록과 검증값](manifest.json)
- [생성·수정 프롬프트](PROMPTS.json)
- [출력 검사 결과](verification.json)

숯은 바구니 모양을 수정하여 접힌 입구와 주름이 있는 짚자루로 제작했습니다. 종이류, 술병류, 직물류는 작은 아이콘에서도 형태와 소품으로 구별하도록 구성했습니다.

## 물품 목록

| 파일 | 물품 |
| --- | --- |
| `bark.png` | 닥 (묶음) |
| `paper.png` | 한지 (장) |
| `thickPaper.png` | 장지 (장) |
| `patternPaper.png` | 능화지 (장) |
| `ricePaste.png` | 쌀풀 (그릇) |
| `nuruk.png` | 누룩 (덩이) |
| `liquor.png` | 탁주 (동이) |
| `clearWine.png` | 약주 (병) |
| `soju.png` | 소주 (병) |
| `charcoal.png` | 숯 (섬) |
| `riceCake.png` | 시루떡 (판) |
| `jeolpyeon.png` | 절편 (접시) |
| `yakgwa.png` | 약과 (상자) |
| `honey.png` | 꿀 (종지) |
| `sesame.png` | 참깨 (되) |
| `sesameOil.png` | 참기름 (병) |
| `cotton.png` | 목화 (근) |
| `cloth.png` | 무명 (필) |
| `fineCloth.png` | 세목 (필) |
| `dyedCloth.png` | 색무명 (필) |

게임 화면에서 이 경로를 읽도록 하는 UI 연결은 후속 작업입니다. 이 묶음의 검토 결과를 반영한 다음 핵심 사업장 잔여 13종을 제작합니다.
