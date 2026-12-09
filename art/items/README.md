# 한성가록 · 핵심 물품 21종

승인된 쌀 시안의 1990년대 RTS 화풍을 기준으로 제작한 기존 물품 20종에, 승인 쌀 원본의 고정 격자 내보내기 1종을 추가했습니다. **핵심 물품 21종의 제작 파일이 준비되었습니다.** 기존 20종의 상태는 현재 manifest 그대로 유지합니다(사용자 검토 대기). 쌀은 **원본 스타일 승인 · 규격 내보내기 검토 대기**이며 다시 생성하지 않았습니다.

## 파일 규격

- `*.png`: 1024×1024 투명 PNG.
- `source/*-native-128x128.png`: 128×128 indexed PNG, 각 파일 256색 이하.
- 확대본은 네이티브 RGBA 픽셀을 가로·세로로 각각 8번 반복한 파일입니다. 보간으로 새 색을 만들지 않습니다.
- 원화 생성 후 고정 격자로 내보냈으며, 개별 도트를 모두 수작업으로 그렸다는 의미는 아닙니다.

## 검토 자료

- [21종 전체 비교판](preview-all.webp)
- [기존 20종 비교판](preview.png)
- [기존 20종 64px 실제 크기 비교판](review/preview-64.png)
- [파일 목록과 검증값](manifest.json)
- [기존 20종 생성·수정 프롬프트](PROMPTS.json)
- [기존 20종 출력 검사 결과](verification.json)
- [쌀 내보내기·원본 SHA·수치 검사·검토 상태](rice-export.json)

숯은 바구니 모양을 수정하여 접힌 입구와 주름이 있는 짚자루로 제작했습니다. 종이류, 술병류, 직물류는 작은 아이콘에서도 형태와 소품으로 구별하도록 구성했습니다.

## 물품 목록

| 파일 | 물품 |
| --- | --- |
| `rice.png` | 쌀 (되) |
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

게임 화면에서 이 경로를 읽도록 하는 UI 연결은 후속 작업입니다. 사업장 14종의 제작 파일도 [사업장 폴더](../shops/README.md)에 준비했으며 사용자 검토 상태를 별도로 기록합니다. 기존 20종 프롬프트·검사 파일은 수정하지 않았고, 새 쌀 기록은 `rice-export.json`으로 분리했습니다.

