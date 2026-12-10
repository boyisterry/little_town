import { places } from './world-data.js'

export const medicalWarehouse = 'medical_store'

const clinicRoles = ['全科医生', '护士', '社区公卫医师']
const pharmacyRoles = ['药师', '药师', '药房助理']
const primaryPrograms = ['primary', 'prevention', 'stabilize', 'prenatal']
export const healthSites = {
  hospital: { name: '综合医院', programs: ['emergency', 'inpatient', 'specialist', 'maternity', 'primary', 'prevention', 'pharmacy'], beds: 13,
    roles: ['急诊医生', '住院医师', '护士', '妇幼医师', '药师', '医学工程师', '全科医生'] },
  clinic_west: { name: '基层卫生站', programs: primaryPrograms, roles: clinicRoles },
  clinic_north: { name: '基层门诊', programs: primaryPrograms, roles: clinicRoles },
  clinic_south: { name: '基层卫生中心', programs: primaryPrograms, roles: clinicRoles },
  east_clinic: { name: '基层门诊', programs: primaryPrograms, roles: clinicRoles },
  clinic_east: { name: '康复中心', programs: ['rehab', 'primary'], roles: ['康复治疗师', '全科医生', '护士'] },
  care_east: { name: '社区护理', programs: ['rehab'], roles: ['社区护士', '康复治疗师', '社区照护员'] },
  lab_central: { name: '公共卫生与检验', programs: ['testing'], roles: ['检验技师', '检验技师', '检验助理'] },
  pharmacy_west: { name: '社区药房', programs: ['pharmacy'], roles: pharmacyRoles },
  pharmacy_east: { name: '社区药房', programs: ['pharmacy'], roles: pharmacyRoles },
  pharmacy_south: { name: '社区药房', programs: ['pharmacy'], roles: pharmacyRoles },
  ...Object.fromEntries(Object.values(places).filter(place => place.communityClinic)
    .map(place => [place.id, { name: '社区门诊', programs: primaryPrograms, roles: clinicRoles }])),
}

export const medicalPrograms = {
  primary: { name: '基层问诊', duration: 27, health: 16, kit: 0.004, power: 0.009, water: 0.013, roles: /医生|医师/ },
  prevention: { name: '预防保健', duration: 23, health: 12, kit: 0.003, power: 0.007, water: 0.010, roles: /医生|医师|护士/ },
  stabilize: { name: '社区急救与转诊', duration: 21, health: 18, kit: 0.009, power: 0.012, water: 0.018, roles: /医生|医师|护士/ },
  emergency: { name: '急诊处置', duration: 38, health: 35, kit: 0.012, medicine: 0.005, power: 0.022, water: 0.026, equipment: true, roles: /医生|医师|护士/ },
  inpatient: { name: '住院观察', duration: 100, health: 40, kit: 0.006, medicine: 0.004, power: 0.013, water: 0.021, equipment: true, bed: true, roles: /医师|护士/ },
  specialist: { name: '专科复诊', duration: 38, health: 28, kit: 0.006, power: 0.018, water: 0.017, equipment: true, roles: /医生|医师/ },
  maternity: { name: '妇幼门诊', duration: 30, health: 24, kit: 0.004, power: 0.015, water: 0.018, equipment: true, roles: /妇幼|全科|护士/ },
  prenatal: { name: '社区孕期随访', duration: 22, health: 13, kit: 0.003, power: 0.008, water: 0.012, roles: /全科医生|公卫医师|护士/ },
  rehab: { name: '康复护理', duration: 45, health: 22, kit: 0.002, power: 0.010, water: 0.012, equipment: true, roles: /康复|护士/ },
  testing: { name: '检验与出报告', duration: 26, health: 2, kit: 0.010, power: 0.026, water: 0.025, equipment: true, roles: /检验技师/ },
  pharmacy: { name: '按处方取药', duration: 14, health: 18, dose: 0.28, power: 0.008, roles: /药师/ },
}

export const healthIntentPrograms = { exam: 'primary', 'follow-up': 'specialist', recover: 'rehab', maternal: 'prenatal', prevention: 'prevention' }

export function medicalStaffCan(person, id, program) {
  return person.work === id && ['worker', 'owner'].includes(person.kind)
    && (program ? medicalPrograms[program]?.roles.test(person.role)
      : healthSites[id]?.programs.some(key => medicalPrograms[key].roles.test(person.role)))
}
