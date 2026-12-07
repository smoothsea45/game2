# 한성가록 아트 요청서 (GPT용 프롬프트)

지금 게임에서 도형으로만 되어 있는 것을 그림으로 바꾸기 위한 요청서다. 그림을 받으면 `art/` 폴더에 넣고 Claude에게 "아트 넣어줘"라고 하면 된다. 받은 그림을 화면에 연결하는 코드는 아직 없고, 그림이 오면 붙인다.

## 0. 쓰는 법
1. ChatGPT(이미지 생성)에 **1절 공통 스타일**을 먼저 보내고, 참고 그림 2장을 함께 붙인다.
   - `portraits/head.webp`: 초상화와 일러스트 톤
   - `docs/screens/core-e7-landscape-town-lots.png`: 3D 마을 색감
2. 그다음 2~8절의 프롬프트를 **한 번에 한 장씩** 보낸다. 여러 장을 한 번에 그리게 하면 화풍이 흔들린다.
3. 같은 묶음(예: 물품 아이콘)은 같은 대화에서 이어서 그리게 하고, 화풍이 흔들리면 "앞 그림과 같은 선 굵기·채색으로"라고 덧붙인다.
4. 받은 파일은 9절 이름 규칙대로 저장한다. png로 받아도 된다(webp 변환은 Claude가 한다).

## 1. 공통 스타일 (첫 메시지로 붙여 넣기)
```
You are illustrating assets for a Korean historical management game set in Hanseong (Seoul), year 1600, Joseon dynasty.
Common art style for every image I ask for:
- Late-Joseon genre painting feel (Kim Hong-do / Shin Yun-bok inspiration): confident brown-black ink outlines with slight brush texture, soft muted watercolor wash.
- Palette: warm hanji cream, ochre, earthy brown, pine green, indigo, muted cinnabar red. No neon, no glossy 3D render, no anime look.
- Historically plausible Joseon objects, clothing, and architecture (no Chinese or Japanese elements, no modern items, no text or letters in the image unless I ask).
- Clean silhouette that still reads at small size (64 px).
- I will attach a reference portrait and a game screenshot: match that tone.
Reply only with the image each time.
```

## 2. 물품 아이콘 (우선순위 1)
지금은 24칸 선 아이콘이라 시장 카드·창고 칸에서 무슨 물건인지 알아보기 어렵다.

**공통 꼬리말**(각 프롬프트 뒤에 붙이기):
```
Single object icon, 3/4 top-down view, centered, fills about 80% of the frame, transparent background (no paper, no shadow box), square 1024x1024. Ink outline + watercolor wash in the common style.
```

| 파일 | 물품 | 프롬프트 |
|---|---|---|
| `art/items/rice.png` | 쌀 (되) | A square wooden Joseon rice measure (doe) heaped with polished white rice grains. |
| `art/items/bark.png` | 닥 (묶음) | A bundle of peeled paper-mulberry (dak) bark strips, pale beige-brown, tied in the middle with straw rope. |
| `art/items/paper.png` | 한지 (장) | A neat stack of cream-white Korean hanji sheets with visible fibers, the top sheet slightly curled. |
| `art/items/thickPaper.png` | 장지 (장) | A thick stack of heavy, slightly yellowish hanji (jangji) tied with a paper string, visibly thicker than normal hanji. |
| `art/items/patternPaper.png` | 능화지 (장) | A sheet of hanji with a subtle embossed diamond-and-flower (neunghwa) pattern, laid over two plain sheets. |
| `art/items/nuruk.png` | 누룩 (덩이) | A round flat cake of Korean nuruk fermentation starter, rough cracked wheat surface, resting on a bit of straw. |
| `art/items/liquor.png` | 탁주 (동이) | A brown earthenware dongi jar filled with milky white makgeolli, a gourd ladle resting on the rim. |
| `art/items/clearWine.png` | 약주 (병) | A white porcelain wine bottle of clear yakju, mouth plugged with rolled paper, a small cup beside it. |
| `art/items/soju.png` | 소주 (병) | A small white porcelain soju bottle with a narrow neck, faint blue line decoration, rolled-paper stopper. |
| `art/items/charcoal.png` | 숯 (섬) | A straw sack (seom) open at the top, filled with black lumps of wood charcoal. |
| `art/items/riceCake.png` | 시루떡 (판) | A square slab of sirutteok (steamed layered rice cake with red-bean powder layers) on a wooden board, one piece cut out. |
| `art/items/jeolpyeon.png` | 절편 (접시) | A plate of jeolpyeon: flat stamped rice cakes, white and mugwort green, with flower stamp patterns. |
| `art/items/yakgwa.png` | 약과 (상자) | An open small wooden box of yakgwa: flower-shaped honey cookies, glossy amber, sprinkled with pine nuts. |
| `art/items/honey.png` | 꿀 (종지) | A small celadon jongji dish of golden honey with a wooden dipper. |
| `art/items/sesame.png` | 참깨 (되) | A wooden measure filled with light sesame seeds, a few dried sesame pods beside it. |
| `art/items/sesameOil.png` | 참기름 (병) | A small round brown ceramic bottle of sesame oil, glossy drip on the neck, rolled-paper stopper. |
| `art/items/ricePaste.png` | 쌀풀 (그릇) | A wooden bowl of white rice-starch paste with a flat paste brush resting across it. |
| `art/items/cotton.png` | 목화 (근) | A small pile of fluffy raw cotton bolls with dry brown husks. |
| `art/items/cloth.png` | 무명 (필) | A rolled bolt of unbleached off-white cotton cloth (mumyeong), loose end hanging. |
| `art/items/fineCloth.png` | 세목 (필) | A neatly folded bolt of very fine white cotton cloth tied with a thin red cord. |
| `art/items/dyedCloth.png` | 색무명 (필) | Three folded cotton cloths stacked: indigo, safflower red, and gardenia yellow. |

**우선순위 2**(지금 core 모드에 안 나오는 물품, 나중에): 약초 herb, 탕약 decoction, 환약 pill, 청심환 cheongsim, 필사본 copybook, 언해본 eonhae, 족보 jokbo. 같은 꼬리말을 쓰고 각각 다음을 그린다.
- 약초 herb: 말린 약초 뿌리 묶음
- 탕약 decoction: 탕약 그릇과 약첩
- 환약 pill: 종이에 싼 환약
- 청심환 cheongsim: 금박 싼 둥근 환
- 필사본 copybook: 실로 묶은 책
- 언해본 eonhae: 한글 언해 책. 표지 글씨는 쓰지 말 것
- 족보 jokbo: 두꺼운 족보 책과 보자기

## 3. 사업장 그림 (짓기 시트·단 카드, 우선순위 1)
짓기 시트가 지금 아이콘만 보여 준다. 업종마다 1~3단을 같은 구도로 그린다.

**공통 꼬리말**:
```
Wide illustration of a Joseon shop building seen from a 3/4 elevated street view, people working inside, cream hanji paper background with soft vignette (no transparent background), 1536x1024. Same camera angle for every image in this series so the three tiers can be compared.
```

| 파일 | 이름 | 프롬프트 |
|---|---|---|
| `art/shops/paperShop-1.png` | 한지 공방 | A small thatched-roof hanji workshop: one wooden vat (balteul) for dipping paper screens, sheets drying on a wall board, bark bundles at the door. |
| `art/shops/paperShop-2.png` | 지소 | A larger tiled-roof paper mill (jiso): two vats, a drying yard with many hanji sheets on boards, a storeroom of bark bundles, a small sales counter at the front. |
| `art/shops/paperShop-3.png` | 큰 지소 | A grand paper mill compound with several tiled buildings, many workers, a press for patterned paper, carts loading stacks of paper. |
| `art/shops/brewery-1.png` | 주막 | A humble thatched roadside tavern (jumak): earthenware jars along the wall, a low wooden platform where customers drink, the hostess ladling makgeolli. |
| `art/shops/brewery-2.png` | 술도가 | A tiled brewery (suldoga): rows of large fermentation jars, a nuruk drying room, workers carrying jars, a drinking hall (suljeong) at the front. |
| `art/shops/brewery-3.png` | 큰 술도가 | A large brewery compound with a soju still (sojugori) steaming over a fire, many jar rows, a big drinking hall with guests. |
| `art/shops/riceCake-1.png` | 떡집 | A small rice cake shop: a steaming earthenware siru steamer on a fire, a wooden pounding board, slabs of rice cake on the counter. |
| `art/shops/riceCake-2.png` | 큰 떡집 | A bigger rice cake shop: two siru steamers, a rice storeroom with sacks, workers stamping jeolpyeon, a display counter of cakes. |
| `art/shops/riceCake-3.png` | 떡전 | A famous rice cake market shop (tteokjeon) with a long display counter of many cakes and yakgwa boxes, customers lining up. |
| `art/shops/stall.png` | 좌판 | A merchant's street stall on Jongno: a straw mat and low wooden rack with assorted goods (paper, jars, cakes), a merchant in a gat hat calling to passers-by. |
| `art/shops/lot.png` | 빈터 | An empty walled building lot in Hanseong with stone footings, stakes, and a small wooden sign post, weeds, ready for construction. |
| `art/shops/market.png` | 시전 | The Jongno government-licensed market row (sijeon): long tiled shop buildings, shutters open, many goods, crowds. |
| `art/shops/home.png` | 본가 | A modest Joseon family house (bonga) with a tiled main hall, a courtyard, jangdokdae jars, laundry drying. |
| `art/shops/office.png` | 관아 | A government office (gwana) gate with officials and a clerk at a desk receiving goods. |

## 4. 초상 (우선순위 1: 얼굴 늘리기)
지금 초상은 4장(`portraits/head·apprentice·porter·rival.webp`)이다. 출신이 달라도, 여성 가주를 골라도 가주 얼굴이 같고, 고용인도 몇 얼굴이 되풀이된다.

**공통 꼬리말**:
```
Bust portrait, head and shoulders, facing slightly to the side, cream hanji paper background with soft texture, square 512x512, same framing and brushwork as the attached reference portrait.
```

| 파일 | 인물 | 프롬프트 |
|---|---|---|
| `portraits/elder.png` | 늙은 장인 | An elderly Joseon master papermaker, weathered kind face, white topknot under a horsehair manggeon headband, rolled-up sleeves of a work jeogori, paper fibers on his hands. |
| `portraits/jumo.png` | 주모(술집 가주) | A Joseon tavern hostess (jumo) in her forties, hair in a bun with a wooden binyeo pin, apron over a chima, confident shrewd smile. |
| `portraits/default.png` | 빈자리 기본 얼굴 | A plain Joseon commoner man with a neutral expression, simple white hanbok, headband. |
| `portraits/headF.png` | 여성 가주 | A Joseon woman head of a merchant family, around thirty-five, composed and sharp gaze, hair in a neat chignon with a silver binyeo, dark green jeogori and deep blue chima. |
| `portraits/cake.png` | 떡집 가주 | A cheerful Joseon rice cake maker in his thirties, flour on the sleeves, headband, sturdy arms. |
| `portraits/trader.png` | 상인 가주 | A shrewd Joseon market trader in his forties wearing a black gat and a durumagi, a string of brass coins (yeopjeon) in hand, thin mustache. |
| `portraits/maid.png` | 여성 일꾼 | A young Joseon working woman with a long braid tied with a red daenggi ribbon, plain cotton hanbok, rolled sleeves. |
| `portraits/official.png` | 관아 아전 | A Joseon government clerk (ajeon) in a dark official hat and blue robe, holding a ledger, slightly arrogant look. |

## 5. 이벤트 카드 그림 (우선순위 2)
카드 위쪽 띠에 들어간다. 물건은 출신마다 달라지므로 물건이 아닌 장면을 그린다.

**공통 꼬리말**:
```
Horizontal scene illustration, cream paper background, 1536x768, no text.
```

| 파일 | 카드 | 프롬프트 |
|---|---|---|
| `art/cards/order.png` | 관아 주문 | A government runner in uniform delivering a sealed order document to a shopkeeper at a workshop door. |
| `art/cards/fair.png` | 장날 | A bustling five-day market day: crowds, peddlers with A-frame jige, colorful goods, a drum performer. |
| `art/cards/rain.png` | 비 | Heavy summer rain over a Hanseong street, people under straw rain capes, a shopkeeper pulling goods under the eaves. |
| `art/cards/dump.png` | 덤핑 | A rival merchant's cart unloading a huge pile of cheap goods at the market while other sellers frown. |
| `art/cards/blight.png` | 흉작 | Dry cracked farm fields, a worried farmer holding a thin harvest bundle, ox cart half empty. |
| `art/cards/push.png` | 일꾼 독려 | A shop master encouraging tired workers at dusk, lantern light, workers bowing and getting back to work. |
| `art/cards/dusk.png` | 해 질 녘 정산 | A merchant at dusk counting strings of coins (yeopjeon) at a low desk by lamplight, ledger open. |
| `art/cards/unlock.png` | 새 단 해금 | A proud shop owner hanging a new wooden signboard over an expanded shop, neighbors watching (the signboard is blank). |

## 6. 개선 아이콘 (우선순위 3)
개선 나무의 칸 그림이다. 2절과 같은 꼬리말(투명 배경 물건 아이콘)을 쓴다.
- 파일: `art/upgrades/<업종>-<이름>.png` (예: `art/upgrades/paperShop-발틀 개량.png`)
- 한지 공방: 발틀 개량(개량한 종이 뜨는 틀), 창고 확장, 판매칸, 작업대 추가, 발틀 하나 더, 큰 창고, 능화판(무늬 새긴 나무판), 큰 판매대, 작업대 하나 더
- 술도가: 누룩방, 독 창고, 술청, 큰 술독, 누룩방 하나 더, 큰 독 창고, 소줏고리(소주 내리는 증류기), 큰 술청, 술독 하나 더
- 떡집: 큰 시루, 쌀 광, 떡 판매대, 떡판 추가, 시루 하나 더, 큰 쌀 광, 약과판(약과 찍는 나무 틀), 큰 판매대, 떡판 하나 더

프롬프트 예: `A large earthenware siru rice-cake steamer with holes in the bottom, on an iron pot.` + 꼬리말. "하나 더"와 "큰 ~"은 앞 그림과 같은 물건을 2개 그리거나 크게 그리게 한다.

## 7. 3D 쪽 (우선순위 2) — 텍스처와 3면도
3D 마을은 Three.js로 상자·원기둥을 짜 맞춘 저폴리 모델이다(`architecture.js`·`characters.js`·`interior.js`·`landscape.js`). GPT 이미지 생성으로는 3D 모델 파일(GLB)을 바로 받을 수 없다(확실하지 않음, 쓰는 도구에 따라 다름). 그래서 두 가지를 받는다.

### 7-1. 이음매 없는 텍스처 (지금 단색 면에 바로 입힐 수 있음)
**공통 꼬리말**:
```
Seamless tileable texture, flat orthographic top-down view, even lighting, no shadows or perspective, 1024x1024, slightly painterly to match a low-poly stylized game (not photoreal).
```

| 파일 | 프롬프트 |
|---|---|
| `art/tex/giwa.png` | Dark grey Korean giwa clay roof tiles in rows, concave and convex tiles alternating. |
| `art/tex/thatch.png` | Golden-brown rice-straw thatch (choga roof) with rope netting. |
| `art/tex/mudwall.png` | Light ochre mud-plaster wall with straw fibers and a few small stones. |
| `art/tex/wood.png` | Weathered brown pine wood planks, vertical grain, for pillars and doors. |
| `art/tex/road.png` | Packed sandy dirt road with faint cart tracks and footprints. |
| `art/tex/stone.png` | Rough granite foundation stones, irregular, light grey. |
| `art/tex/hanji-ui.png` | Cream hanji paper with visible long fibers, very subtle, for UI panel backgrounds. |

### 7-2. 3면도 컨셉 시트 (모델을 다시 짤 때 기준 그림)
받은 3면도로 Claude가 Three.js 모델을 다시 짜거나, 이미지→3D 도구(Meshy·Tripo 등)에 넣어 GLB를 만든다.

**공통 꼬리말**:
```
Character/prop turnaround model sheet for a low-poly stylized 3D game: front view, side view, back view side by side on a plain light background, orthographic, flat colors with simple shading, clear proportions, no text labels, 1536x1024.
```

| 파일 | 프롬프트 |
|---|---|
| `art/ref/person-head.png` | A Joseon merchant family head: black gat hat, white durumagi coat, simple shoes. Chunky low-poly proportions (head about 1/5 of the height). |
| `art/ref/person-porter.png` | A Joseon porter carrying a wooden A-frame jige on his back, headband, rolled trousers, straw sandals. |
| `art/ref/person-apprentice.png` | A young Joseon workshop apprentice, topknot-less boy hair tied back, short jeogori, apron. |
| `art/ref/person-woman.png` | A Joseon working woman in jeogori and long chima, hair in a bun, carrying a basket on her head. |
| `art/ref/cart-ox.png` | A Joseon ox cart with two big wooden spoked wheels, loaded with straw sacks. |
| `art/ref/shop-paper.png` | Small thatched hanji workshop building: front, side, and top views, with the paper vat visible through an open front. |
| `art/ref/shop-jumak.png` | Small thatched roadside tavern building with an open platform floor and jars: front, side, and top views. |
| `art/ref/shop-tteok.png` | Small tiled rice cake shop with a front counter and a steamer chimney: front, side, and top views. |
| `art/ref/props-workshop.png` | Workshop props on one sheet: hanji vat (balteul), drying board, siru steamer, pounding board, large onggi jar, sojugori still. |

## 8. UI 선 아이콘 (선택, 우선순위 3)
버튼에 쓰는 선 아이콘(`icons.js`, 약 110개)은 지금처럼 단순한 선이 맞다. 그림으로 바꾸지 않는다. 다시 그리고 싶을 때만 GPT에게 SVG 코드로 받는다.
```
Draw an SVG icon: viewBox="0 0 24 24", a single <path> using stroke="currentColor", fill="none", stroke-width 1.8, round caps and joins, no text, readable at 20px. Subject: <대상>. Reply with only the SVG code.
```

## 9. 납품 규칙
- 폴더·이름은 표의 "파일" 칸 그대로 쓴다. 영어 이름이 코드의 물품·건물 키다.
- 형식: png(투명 배경은 png로). 크기는 각 꼬리말대로. 줄여서 webp로 바꾸는 것은 Claude가 한다.
- 화풍이 맞지 않는 그림은 넣기 전에 다시 받는다. 특히 한복·갓·기와가 중국식이나 일본식이 아닌지, 그림 안에 글씨가 없는지 본다.
- 순서 추천: 2절 물품(21장) → 4절 초상(8장) → 3절 사업장(14장) → 7-1 텍스처 → 5절 카드 → 6절 개선 → 7-2 3면도.
