// The LMS API. A development build talks to one on the developer's computer.
export const API_URL = __DEV__ ? 'http://10.0.2.2:8000/api' : 'https://erp.flpworldwide.com/api';

export const APP_VERSION: string = require('../package.json').version;
