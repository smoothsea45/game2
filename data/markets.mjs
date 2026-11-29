// 시세 = clamp(base - floor(시장 재고 / perUnits), min, max)
export const markets = {
  market: {
    paper:{base:11, perUnits:3, min:3, max:11, decayEvery:9},
    bark:{restockDaily:3, cap:12},
    cotton:{restockDaily:4, cap:12},
    cloth:{base:16, perUnits:2, min:5, max:16, decayEvery:14},
    orders:{office:{item:'paper', qty:6, pay:48, fromDay:2, perDay:1}},
    labor:{seconds:6, pay:3}
  },
  yangju: {
    rice:{restockDaily:6, cap:12},
    liquor:{base:6, perUnits:4, min:2, max:6, decayEvery:6}
  }
};
