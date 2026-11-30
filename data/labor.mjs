// 고용: 장소, 일급, 이름·모습 목록, 역할 이름, 공사 정원
export const labor = {
  hireAt:'market', wage:3,                  // 종로 시전에서 고용, 하루 일급 3말
  names:['갑돌','막쇠','순덕','끝녀','억쇠','점례','칠복','복순'],
  looks:['porter','apprentice'],             // 고용 순번으로 돌아가며
  roles:{crafter:'장인', hauler:'짐꾼', builder:'목수', guard:'호위꾼', escort:'수행 호위'},
  builderSlots:3                             // 공사 현장 하나에 목수 정원
};
