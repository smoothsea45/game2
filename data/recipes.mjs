export const recipes = {
  hanji: {name:'한지 뜨기', inputs:{bark:1}, outputs:{paper:4}, seconds:9, action:'발로 한지를 뜨는 중'},
  weave: {name:'무명 짜기', inputs:{cotton:1}, outputs:{cloth:1}, seconds:60, action:'베틀에서 무명을 짜는 중'},
  brew:  {name:'탁주 빚기', inputs:{rice:1}, outputs:{liquor:2}, seconds:45, action:'술독에 탁주를 빚는 중'},
  jangji:    {name:'장지 뜨기',   inputs:{bark:2},   outputs:{thickPaper:3},   seconds:24,  action:'두꺼운 장지를 뜨는 중'},
  neunghwa:  {name:'능화지 뜨기', inputs:{bark:3},   outputs:{patternPaper:2}, seconds:40,  action:'능화판으로 무늬를 박는 중'},
  fineWeave: {name:'세목 짜기',   inputs:{cotton:2}, outputs:{fineCloth:1},    seconds:90,  action:'가는 실로 세목을 짜는 중'},
  dyeWeave:  {name:'색무명 짜기', inputs:{cotton:3}, outputs:{dyedCloth:1},    seconds:120, action:'쪽물 들인 실로 무명을 짜는 중'},
  clearBrew: {name:'약주 거르기', inputs:{rice:2},   outputs:{clearWine:2},    seconds:60,  action:'술독 위 맑은 약주를 거르는 중'},
  distill:   {name:'소주 내리기', inputs:{rice:3},   outputs:{soju:1},         seconds:90,  action:'소줏고리로 소주를 내리는 중'}
};
