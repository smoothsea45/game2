// 유형에는 장소 id를 쓰지 않는다. 거래 상대 장소는 시나리오 인스턴스의 `trade`에 적는다.
export const buildingTypes = {
  home:      {name:'본가', model:'home', storage:['shelf']},
  paperShop: {name:'한지 공방', model:'workshop', storage:['shelf','reserved'],
              operation:{
                recipe:'hanji',
                staff:{crafter:1, hauler:1},
                buy:{item:'bark', lot:3, price:5, restockBelow:1},
                sell:{item:'paper', role:'stall', batch:4}
              }},
  rivalShop: {name:'지물전', model:'rival', storage:['shelf','reserved']},
  market:    {name:'시전', model:'market', storage:['seller','pickup','stall','office'], public:true},
  countryMarket:{name:'장터', model:'cottage', storage:['seller','pickup','stall'], public:true},
  lot:       {name:'빈터', storage:[], rentPerDay:4}
};
