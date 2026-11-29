// 시세 = clamp(base - floor(시장 재고 / perUnits), min, max)
export const markets = {
  market: {
    paper:{base:11, perUnits:3, min:3, max:11, decayEvery:9},
    bark:{restockDaily:3, cap:12},
    cotton:{restockDaily:12, cap:16},
    cloth:{base:8, perUnits:2, min:4, max:8, decayEvery:14},
    orders:{office:{item:'paper', qty:6, pay:48, fromDay:2, perDay:1}},
    labor:{seconds:6, pay:3}
  },
  yangju: {
    rice:{restockDaily:12, cap:18},
    liquor:{base:3, perUnits:4, min:1, max:3, decayEvery:6}
  }
};
