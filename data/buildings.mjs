// 유형에는 장소 id를 쓰지 않는다. 거래 상대 장소는 시나리오 인스턴스의 `trade`에 적는다.
export const buildingTypes = {
  home:      {name:'본가', model:'home', storage:['shelf']},
  paperShop: {name:'한지 공방', model:'workshop', storage:['shelf','reserved'],
              operation:{
                recipe:'hanji',
                buy:{item:'bark', lot:3, price:5, restockBelow:1},
                sell:{item:'paper', role:'stall', batch:4},
                carry:{paper:4, bark:3}
              },
              levels:[{staff:{crafter:1, hauler:1}}, {staff:{crafter:2, hauler:1}, cost:40, labor:90}],
              build:{cost:60, labor:120}},
  clothShop: {name:'베 짜는 집', model:'weaver', storage:['shelf','reserved'],
              levels:[{staff:{crafter:1, hauler:1}}, {staff:{crafter:2, hauler:1}, cost:45, labor:90}],
              build:{cost:70, labor:140},
              operation:{
                recipe:'weave',
                buy:{item:'cotton', lot:4, price:6, restockBelow:1},
                sell:{item:'cloth', role:'stall', batch:2},
                carry:{cloth:3, cotton:4}
              }},
  brewery:   {name:'술도가', model:'brewery', storage:['shelf','reserved'],
              levels:[{staff:{crafter:1, hauler:1}}, {staff:{crafter:2, hauler:1}, cost:35, labor:90}],
              build:{cost:50, labor:120},
              operation:{
                recipe:'brew',
                buy:{item:'rice', lot:3, price:4, restockBelow:1},
                sell:{item:'liquor', role:'stall', batch:6},
                carry:{liquor:6, rice:3}
              }},
  rivalShop: {name:'지물전', model:'rival', storage:['shelf','reserved']},
  market:    {name:'시전', model:'market', storage:['seller','pickup','stall','office'], public:true},
  countryMarket:{name:'장터', model:'cottage', storage:['seller','pickup','stall'], public:true},
  lot:       {name:'빈터', storage:[], rentPerDay:4}
};
