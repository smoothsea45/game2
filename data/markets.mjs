// 시장 규칙: markets[시장][물품] = {base, perUnits, min, max, spread, need, restockDaily?, cap?}
//   bid(파는 값) = clamp(base - floor(시장 재고 / perUnits), min, max), ask(사는 값) = bid + spread
//   need = 인구 100명당 하루 소비량(하루 수요 = 고을 인구 × need / 100, data/towns.mjs), restockDaily·cap = 날 바뀔 때 입고
//   수요 배수: 단계 시작 때 bid가 base의 1/k 이하면 그 단계 소모가 k배(k = max(1, floor(base / bid))) — 값이 싸면 더 사 간다
export const markets = {
  market: {
    bark:   {base:2,  perUnits:6, min:1, max:2,  spread:1, need:0,   restockDaily:15, cap:24},
    paper:  {base:11, perUnits:3, min:3, max:11, spread:1, need:6},
    cotton: {base:2,  perUnits:12, min:1, max:2,  spread:1, need:2,   restockDaily:12, cap:16},
    cloth:  {base:8,  perUnits:2, min:4, max:8,  spread:1, need:2},
    rice:   {base:4,  perUnits:8, min:2, max:4,  spread:1, need:4,   restockDaily:24, cap:40},
    liquor: {base:6,  perUnits:3, min:2, max:6,  spread:1, need:2},
    thickPaper:   {base:16, perUnits:3, min:5, max:16, spread:1, need:2},
    patternPaper: {base:26, perUnits:2, min:8, max:26, spread:1, need:1},
    fineCloth:    {base:14, perUnits:2, min:6, max:14, spread:1, need:1},
    dyedCloth:    {base:22, perUnits:2, min:9, max:22, spread:1, need:1},
    clearWine:    {base:10, perUnits:3, min:4, max:10, spread:1, need:2},
    soju:         {base:18, perUnits:2, min:7, max:18, spread:1, need:1},
    herb:         {base:3,  perUnits:6, min:2, max:3,  spread:1, need:0,   restockDaily:6,  cap:12},
    riceCake:     {base:5,  perUnits:3, min:2, max:5,  spread:1, need:4},
    jeolpyeon:    {base:11, perUnits:3, min:4, max:11, spread:1, need:2},
    yakgwa:       {base:20, perUnits:2, min:7, max:20, spread:1, need:1},
    decoction:    {base:7,  perUnits:3, min:3, max:7,  spread:1, need:2},
    pill:         {base:13, perUnits:2, min:5, max:13, spread:1, need:1},
    cheongsim:    {base:24, perUnits:2, min:8, max:24, spread:1, need:1},
    copybook:     {base:16, perUnits:2, min:6, max:16, spread:1, need:1},
    eonhae:       {base:26, perUnits:2, min:9, max:26, spread:1, need:1},
    jokbo:        {base:34, perUnits:2, min:12, max:34, spread:1, need:1},
    orders:{office:{item:'paper', qty:6, pay:48, fromDay:2, perDay:1}},
    labor:{seconds:6, pay:3}
  },
  yangju: {
    bark:   {base:2,  perUnits:25, min:1, max:2,  spread:1, need:0,   restockDaily:12, cap:24},
    // 7-6: need 4 -> 8. 양주 노선 한지 20장 하루 2운행이 수요 12장을 넘어 값이 무너져 현지 판매보다 손해였다(−52/일). 8이면 +21/일, 노선 총익 193/일 > 손 장사 160/일.
    paper:  {base:13, perUnits:3, min:3, max:13, spread:1, need:8},
    cotton: {base:2,  perUnits:10, min:1, max:2,  spread:1, need:2,   restockDaily:6,  cap:12},
    cloth:  {base:10, perUnits:2, min:5, max:10, spread:1, need:1},
    rice:   {base:3,  perUnits:14, min:1, max:3,  spread:1, need:4,   restockDaily:24, cap:30},
    liquor: {base:4,  perUnits:4, min:1, max:4,  spread:1, need:16},
    thickPaper:   {base:18, perUnits:2, min:6, max:18, spread:1, need:1},
    patternPaper: {base:28, perUnits:2, min:9, max:28, spread:1, need:1},
    fineCloth:    {base:16, perUnits:2, min:7, max:16, spread:1, need:1},
    dyedCloth:    {base:24, perUnits:2, min:10, max:24, spread:1, need:1},
    clearWine:    {base:8,  perUnits:3, min:3, max:8,  spread:1, need:4},
    soju:         {base:16, perUnits:2, min:6, max:16, spread:1, need:2},
    // 7-3: 사 가는 곳이 한가 약방뿐이라 재고가 늘 상한에 붙어 bid가 99% min이었다. 양주 사람이 약초를 쓰게(need 3) + 입고 14로 재고가 문턱(10) 둘레에서 오르내린다(40일 측정 min 50%).
    herb:         {base:2,  perUnits:10, min:1, max:2, spread:1, need:3,   restockDaily:14, cap:24},
    riceCake:     {base:4,  perUnits:3, min:1, max:4,  spread:1, need:3},
    jeolpyeon:    {base:9,  perUnits:3, min:3, max:9,  spread:1, need:1},
    yakgwa:       {base:18, perUnits:2, min:6, max:18, spread:1, need:1},
    decoction:    {base:6,  perUnits:3, min:2, max:6,  spread:1, need:2},
    pill:         {base:12, perUnits:2, min:4, max:12, spread:1, need:1},
    cheongsim:    {base:26, perUnits:2, min:9, max:26, spread:1, need:1},
    copybook:     {base:14, perUnits:2, min:5, max:14, spread:1, need:1},
    eonhae:       {base:24, perUnits:2, min:8, max:24, spread:1, need:1},
    jokbo:        {base:30, perUnits:2, min:10, max:30, spread:1, need:1}
  }
};
