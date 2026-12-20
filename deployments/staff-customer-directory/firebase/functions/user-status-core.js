const USER_STATUS_INACTIVE = 'inativo';

const normalizeUserStatus = (value) => String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const isUserActive = (profile = {}, authRecord = null) => {
  if (profile?.ativo === false || authRecord?.disabled === true) return false;
  return normalizeUserStatus(profile?.status) !== USER_STATUS_INACTIVE;
};

module.exports={isUserActive};
