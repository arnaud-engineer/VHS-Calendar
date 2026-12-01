// Zoom is relative to the 4:3 tube. Values compensate for the player fit and
// persistent encoded borders, while preserving intentional letterboxing and graphics.
// A source logo may be intermittent. Suppress the added logo for that whole archive.
const chaletProgrammePicture = {
  1: {
    jt_VS6MB2qM: { zoom: 1.34, sourceLogo: false }, // TF1-01
    HHkfs9YI16E: { zoom: 1.04, sourceLogo: false }, // TF1-09
    '2-b8TROA4f0': { zoom: 1.06, sourceLogo: false }, // TF1-10, TF1-19
    '-u8XjlDm1AA': { zoom: 1.04, sourceLogo: false }, // TF1-11
    vkzCF0rt_s8: { zoom: 1.04, sourceLogo: false }, // TF1-12
    doavxvNyXXs: { zoom: 1.34, sourceLogo: false }, // TF1-13
    'IZl-tUZamMc': { zoom: 1.04, sourceLogo: false }, // TF1-14
    SokaX1gUh0M: { zoom: 1.34, sourceLogo: false }, // TF1-17
    Kd4gZ6L_dZg: { zoom: 1.37, sourceLogo: false }, // TF1-18
    ZIJa4qDhFBw: { zoom: 1.34, sourceLogo: true }, // TF1-23
    IaKqqE0eYsQ: { zoom: 1.48, sourceLogo: false }, // TF1-24
  },
  2: {
    csmlL8mTX0U: { zoom: 1.04, sourceLogo: true }, // F2-13
    TX5_2_MzPQ0: { zoom: 1.37, sourceLogo: false }, // F2-15
    aP4OXPzVbok: { zoom: 1.04, sourceLogo: false }, // F2-22
    iExB8nz20bE: { zoom: 1.35, sourceLogo: true }, // F2-26
    AR7e1C_YTdQ: { zoom: 1.05, sourceLogo: false }, // F2-27
    ia2r3ruQfOE: { zoom: 1.04, sourceLogo: false }, // F2-28
    nPC7739Qzfc: { zoom: 1.4, sourceLogo: false }, // F2-29, F2-30
    ZBQNrWI41oA: { zoom: 1.04, sourceLogo: false }, // F2-32
    EX4d770tO7M: { zoom: 1.04, sourceLogo: false }, // F2-34
    HawOaGygHrM: { zoom: 1.04, sourceLogo: false }, // F2-36
    B327OGAYYFY: { zoom: 1.38, sourceLogo: false }, // F2-37
  },
  3: {
    otgGZxK6Lb8: { zoom: 1.04, sourceLogo: false }, // F3-13
    '34BTnxVqZFc': { zoom: 1.04, sourceLogo: false }, // F3-14
    BNnLO0fSSRQ: { zoom: 1.04, sourceLogo: false }, // F3-25
    '9SOZbrG2Qag': { zoom: 1.04, sourceLogo: false }, // F3-26
    Rz4TyOnVrMI: { zoom: 1.04, sourceLogo: false }, // F3-28
    'gExkb-ATDqs': { zoom: 1.04, sourceLogo: false }, // F3-29
    DJYG2KMh4ug: { zoom: 1.04, sourceLogo: false }, // F3-31
    '42fjsScWBXE': { zoom: 1.47, sourceLogo: false }, // F3-33
    WUELpw88in0: { zoom: 1.44, sourceLogo: false }, // F3-37
    'uWnZH4U-9hI': { zoom: 1.04, sourceLogo: false }, // F3-38
    KmRYF_r2Hmk: { zoom: 1.34, sourceLogo: false }, // F3-39
    '00BOWvi6GZ4': { zoom: 1.34, sourceLogo: false }, // F3-40
  },
  5: {
    'QoU-vzh-LXA': { zoom: 1.04, sourceLogo: true }, // LC-02, LC-03
    Z4T7jHM0B3I: { zoom: 1.39, sourceLogo: true }, // LC-04
    '9Ybp3ptbi0Q': { zoom: 1.04, sourceLogo: false }, // LC-05
    EYqxAnmYDVc: { zoom: 1.55, sourceLogo: false }, // LC-06
    '2RVneA2tD3Y': { zoom: 1.04, sourceLogo: true }, // LC-07
    BJwGnCPzwKY: { zoom: 1.04, sourceLogo: false }, // LC-08
    D5UYu0kxJmU: { zoom: 1.04, sourceLogo: true }, // LC-09
    cnVRpGiUS_c: { zoom: 1.38, sourceLogo: true }, // LC-10
    Fa6vC4knwbc: { zoom: 1.04, sourceLogo: true }, // LC-12
    je3yFEor9dM: { zoom: 1.04, sourceLogo: true }, // LC-13
    vUPs99vRIeY: { zoom: 1.34, sourceLogo: false }, // LC-15
  },
  6: {
    hqYzumYqgHQ: { zoom: 1.04, sourceLogo: true }, // M6-01
    'gcv4Vv-47vo': { zoom: 1.37, sourceLogo: false }, // M6-02
    'ImasYHE-eRo': { zoom: 1.04, sourceLogo: true }, // M6-05
    _MW_Bob4gUc: { zoom: 1.04, sourceLogo: false }, // M6-06, M6-07
    CYp_uIhxzGQ: { zoom: 1.04, sourceLogo: true }, // M6-09
    XW5rOLo21bc: { zoom: 1.1, sourceLogo: true }, // M6-12
    '7z3zWqKHHaA': { zoom: 1.12, sourceLogo: true }, // M6-13
    PNmD_tdPqI4: { zoom: 1.04, sourceLogo: true }, // M6-15
    lBASeXX1EIM: { zoom: 1.04, sourceLogo: false }, // M6-16
    T1LZAhxsa0o: { zoom: 1.06, sourceLogo: false }, // M6-17
    '4ZUecmpTpwI': { zoom: 1.04, sourceLogo: true }, // M6-18
  },
};

// Crop only the stable side borders encoded in these film sources.
const chaletFilmPictureZoom = {
  uK8kLHpiNoE: 1.29,
  '7WtT3LcIyVA': 1.1,
  pUH31TZ40c4: 1.23,
  RkWHJNa_gq0: 1.32,
  'J-nFV3mqcjc': 1.08,
  eivG9kVtqpI: 1.06,
};

// Use the source ID so replacement breaks keep their own framing.
const chaletAdPictureZoom = {
  r3VWZ_3s5qc: 1.5, // TF1 04A and 04B
  '8fPNB7qLcpw': 1.45, // TF1 05
  '-oNTtHEcplA': 1.5, // France 3 17
  uQydR68p2j8: 1.06, // France 3 15
  '6ExESN9gPqg': 1.09, // France 3 19A and 19B
  cgb4KbwRf3k: 1.06, // M6 25
  'vAmHjZta-g4': 1.06, // M6 30
};
