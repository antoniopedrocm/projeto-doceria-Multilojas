const DEFAULT_STORE_TIMEZONE = 'America/Sao_Paulo';

const parseTimeToMinutes = (value) => {
  if (typeof value !== 'string') return null;
  const match = value.match(/^(\d{2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return (hours * 60) + minutes;
};

const getNowInTimeZone = (timezone, now = new Date()) => {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone || DEFAULT_STORE_TIMEZONE,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(now);
  const weekdayRaw = parts.find((part) => part.type === 'weekday')?.value?.toLowerCase() || 'sun';
  const hour = Number(parts.find((part) => part.type === 'hour')?.value || '0');
  const minute = Number(parts.find((part) => part.type === 'minute')?.value || '0');
  const weekdayMap = {sun: 'sun', mon: 'mon', tue: 'tue', wed: 'wed', thu: 'thu', fri: 'fri', sat: 'sat'};
  const weekday = weekdayMap[weekdayRaw.slice(0, 3)] || 'sun';
  return {weekday, minutes: (hour * 60) + minute};
};

const getStoreAvailability = (storeConfig, now = new Date()) => {
  if (!storeConfig || typeof storeConfig !== 'object') return 'CONFIG_UNAVAILABLE';
  const overrideMode = storeConfig?.manualOverride?.mode || 'auto';
  if (overrideMode === 'force_open') return 'OPEN';
  if (overrideMode === 'force_closed') return 'CLOSED';
  if (overrideMode !== 'auto' || typeof storeConfig.timezone !== 'string' ||
      !storeConfig.timezone.trim() || !storeConfig.schedule ||
      typeof storeConfig.schedule !== 'object' || Array.isArray(storeConfig.schedule)) {
    return 'CONFIG_UNAVAILABLE';
  }

  let weekday;
  let minutes;
  try {
    ({weekday, minutes} = getNowInTimeZone(storeConfig.timezone, now));
  } catch (error) {
    return 'CONFIG_UNAVAILABLE';
  }

  const todayConfig = storeConfig.schedule[weekday];
  if (!todayConfig || typeof todayConfig.enabled !== 'boolean') return 'CONFIG_UNAVAILABLE';
  if (!todayConfig.enabled) return 'CLOSED';

  const openMinutes = parseTimeToMinutes(todayConfig.open);
  const closeMinutes = parseTimeToMinutes(todayConfig.close);
  if (openMinutes === null || closeMinutes === null || closeMinutes <= openMinutes) return 'CONFIG_UNAVAILABLE';

  return minutes >= openMinutes && minutes < closeMinutes ? 'OPEN' : 'CLOSED';
};


module.exports={getStoreAvailability};
