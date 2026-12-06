const quarterTurn = Math.PI/2;
export const scenario = {
  id:'hanji',
  families:{
    player:{name:'윤 가문', purse:18, home:'home', calling:'artisan'},
    rival:{name:'박 가문', purse:40, ai:'merchant', home:'rival', calling:'artisan', rank:1},
    // aiFrom: 이 시각(초) 전에는 AI가 아무것도 하지 않는다(3일째 아침 = 615). 골든 대본 시간 밖이라 기록 줄이 밀리지 않는다.
    choe:{name:'최 가문', purse:30, ai:'merchant', aiFrom:615, home:'tavern', calling:'victualer', napsokSpare:120},
    han:{name:'한 가문', purse:35, ai:'merchant', aiFrom:615, home:'herbShop', calling:'scholar'}
  },
  // owner 키가 있으면 소유권 이전이 가능한 터(null = 매각 전). 없으면 공용.
  places:{
    home:{name:'본가', type:'home', town:'hanseong', owner:'player', door:[0,-5], model:[4.9,-5.15,6.5,4.3,-quarterTurn]},
    workshop:{name:'한지 공방', type:'paperShop', town:'hanseong', owner:'player', trade:'market', door:[-16,-4], model:[-20.8,-5,6.2,4.5,quarterTurn]},
    market:{name:'종로 시전', type:'market', town:'hanseong', door:[16,4], model:[21.3,4.5,7.4,4.4,-quarterTurn]},
    // look: 건물 모델을 유형 대신 이 이름으로(박 가문 지물전은 한지 공방과 다른 외형).
    rival:{name:'경쟁 지물전', type:'paperShop', town:'hanseong', owner:'rival', trade:'market', look:'rival', door:[-16,5], model:[-21,5,5.7,4.5,quarterTurn]},
    yangju:{name:'양주 장터', type:'countryMarket', town:'yangju', door:[79,4], model:[85,5.7,6.4,4.4,-quarterTurn]},
    plot:{name:'양주 빈터', type:'lot', town:'yangju', owner:null, trade:'yangju', door:[79,-5], site:[75.3,-6.4,5.2,4.0,quarterTurn],
          footprint:{x:75.1,z:-6.7,w:5.1,d:6.7,h:.86,signX:77.5,signZ:-6.3}},
    // 양주 길(x=79) 옆 서쪽. 빈터 문 [79,-5]·장터 문 [79,4]와 겹치지 않는다.
    tavern:{name:'최가 술도가', type:'brewery', town:'yangju', owner:'choe', look:'tavern', trade:'yangju', door:[79,7.5], model:[74.2,6.8,6.2,4.5,quarterTurn]},
    weaver:{name:'베 짜는 집', type:'clothShop', town:'hanseong', owner:null, forSale:70, trade:'market', door:[9.1,0], model:[9.1,5,6.4,3.2,Math.PI]},
    // 공용 관청(소유 없음). 맨 끝에 두어 장소 순서·길 그래프·문 오프셋을 바꾸지 않는다. 문은 한성 가운데 길(z=0) 위.
    gwana:{name:'한성 관아', type:'office', town:'hanseong', door:[-8,0], model:[-8,-4.6,7,4.2,0]},
    // 한 가문 약방(7-1). 동쪽 길(x=16) 위, 시전 맞은편 북쪽. 시전 문 [16,4]·모델과 마주 보는 대칭 자리.
    herbShop:{name:'한가 약방', type:'apothecary', town:'hanseong', owner:'han', trade:'market', door:[16,-4], model:[21.3,-4.5,6.2,4.4,-quarterTurn]},
    // 양주 관아(7-2). 맨 끝(장소 순서 보존). 양주 큰길(z=0) 북쪽, 장터 맞은편 동쪽. 양주 사건의 고소·검험·재판·노역, 향청 좌수 낙점.
    yangjuGwana:{name:'양주 관아', type:'office', town:'yangju', door:[84,0], model:[84,-4.6,6.6,4.2,0]}
  },
  people:[
    {id:'master', name:'윤서진', role:'가주', family:'player', start:'home', look:'master', portrait:'head', head:true, doorOffset:0,
     abilities:{craft:3, trade:3, vigor:3, stamina:3, charm:4, insight:3, letters:3, martial:3}, traits:['sturdy'], xp:6, kin:{born:1580, sex:'m', lifespan:60, calling:'artisan'}},
    {id:'apprentice', name:'분이', role:'도제', family:'player', start:'workshop', look:'apprentice', doorOffset:-.8,
     job:{place:'workshop', as:'crafter'}},
    {id:'porter', name:'돌석', role:'짐꾼', family:'player', start:'home', look:'porter', doorOffset:1.1,
     job:{place:'workshop', as:'hauler'}, carry:{paper:4, bark:3}},
    {id:'rival', name:'박만길', role:'경쟁 상인', family:'rival', start:'rival', look:'rival', head:true, doorOffset:-1.2,
     abilities:{craft:3, trade:3, vigor:3, stamina:3, charm:3, insight:3, letters:3, martial:3}, kin:{born:1566, sex:'m', lifespan:58, calling:'artisan'}},
    {id:'rivalCrafter', name:'두칠', role:'장인', family:'rival', start:'rival', look:'apprentice', doorOffset:.1,
     job:{place:'rival', as:'crafter'}},
    {id:'rivalHauler', name:'말순', role:'짐꾼', family:'rival', start:'rival', look:'porter', doorOffset:1.3,
     job:{place:'rival', as:'hauler'}},
    {id:'choe', name:'최덕보', role:'경쟁 상인', family:'choe', start:'tavern', look:'rival', head:true, doorOffset:-1.2,
     abilities:{craft:3, trade:3, vigor:3, stamina:3, charm:3, insight:3, letters:3, martial:3}, kin:{born:1572, sex:'m', lifespan:64, calling:'victualer'}},
    {id:'choeCrafter', name:'삼식', role:'장인', family:'choe', start:'tavern', look:'apprentice', doorOffset:.1,
     job:{place:'tavern', as:'crafter'}},
    {id:'choeHauler', name:'언년', role:'짐꾼', family:'choe', start:'tavern', look:'porter', doorOffset:1.3,
     job:{place:'tavern', as:'hauler'}},
    {id:'han', name:'한유겸', role:'경쟁 상인', family:'han', start:'herbShop', look:'rival', head:true, doorOffset:-1.2,
     abilities:{craft:3, trade:3, vigor:3, stamina:3, charm:3, insight:3, letters:5, martial:3}, kin:{born:1568, sex:'m', lifespan:62, calling:'scholar'}},
    {id:'hanCrafter', name:'복례', role:'장인', family:'han', start:'herbShop', look:'apprentice', doorOffset:.1,
     job:{place:'herbShop', as:'crafter'}},
    {id:'hanHauler', name:'팔봉', role:'짐꾼', family:'han', start:'herbShop', look:'porter', doorOffset:1.3,
     job:{place:'herbShop', as:'hauler'}}
  ],
  stock:[
    ['player:workshop:shelf:bark',4], ['market:market:seller:paper',4],
    ['rival:rival:shelf:bark',4], ['market:market:seller:bark',12],
    ['market:market:seller:cotton',8], ['market:yangju:seller:rice',6],
    ['choe:tavern:shelf:rice',3],
    ['han:herbShop:shelf:herb',3], ['market:market:seller:herb',6], ['market:yangju:seller:herb',8]
  ],
  events:['yangjuAppointment'],
  // 핵심 모드(C-1)의 범위: 보이는 장소·시장·물품, 시장에서 움직이는 AI 가문. 그 밖의 장소는 표찰·클릭·매입을 막는다.
  core:{places:['home', 'workshop', 'market', 'rival'], markets:['market'], items:['bark', 'rice', 'paper', 'ricePaste', 'thickPaper', 'patternPaper'], ai:['rival'], aiRest:90, aiShelfCap:24,
    // 공방 공동 작업(사용자 2026-12-03): 배정된 사람들의 공수가 공방에 쌓여 한 번 분량(생산법 초 × crewScale)이 차면 완성. 사람마다 공수 속도(초당).
    crewScale:4, crewRate:{crafter:1, head:.8, other:.6},
    // 빈터(E-7): core에서만 이 장소들이 주인 없는 빈터가 된다(world.mjs useScenario). price = 빈터 값(푼) · prefix = 지은 뒤 이름 앞말("종로 주막").
    lots:{weaver:{name:'종로 빈터', prefix:'종로', price:3000}, gwana:{name:'운종가 빈터', prefix:'운종가', price:2500}}}
};
