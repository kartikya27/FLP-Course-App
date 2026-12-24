import { api, ApiError, logIn, logOut } from '../src/api/client';
import { useSession } from '../src/state/session';
import { fakeServer } from './helpers';

const expired = { status: 401, body: { code: 'TOKEN_EXPIRED', message: 'Your session has expired.' } };
const needsNew = ({ token }: { token?: string }) => (token === 'new' ? { body: { data: 'ok' } } : expired);

beforeEach(() => useSession.getState().setToken('old'));

test('a token that has run out is renewed once, for all requests', async () => {
  const server = fakeServer({
    'GET /a': needsNew,
    'GET /b': needsNew,
    'POST /refresh': () => ({ body: { data: { access_token: 'new' } } }),
  });

  const answers = await Promise.all([api('GET', '/a'), api('GET', '/b')]);

  expect(answers.map(a => a.data)).toEqual(['ok', 'ok']);
  expect(server.count('POST /refresh')).toBe(1);
  expect(useSession.getState().token).toBe('new');
});

test('the login ends when the server refuses to renew it', async () => {
  fakeServer({ 'GET /a': needsNew, 'POST /refresh': () => ({ status: 401, body: { code: 'LOGIN_REQUIRED' } }) });

  await expect(api('GET', '/a')).rejects.toBeInstanceOf(ApiError);
  expect(useSession.getState()).toMatchObject({ status: 'out', token: null, notice: 'Please log in again.' });
});

test('a lost connection or a server problem does not end the login', async () => {
  fakeServer({ 'GET /a': needsNew }); // no answer for /refresh
  await expect(api('GET', '/a')).rejects.toThrow('No connection to the server');
  fakeServer({ 'GET /a': needsNew, 'POST /refresh': () => ({ status: 500, body: {} }) });
  await expect(api('GET', '/a')).rejects.toThrow('The server has a problem');

  expect(useSession.getState()).toMatchObject({ status: 'in', token: 'old' });
});

test('a request that ends after logging out does not log in again', async () => {
  const server = fakeServer({ 'GET /a': () => expired, 'POST /logout': () => ({ body: {} }) });
  const request = api('GET', '/a');
  logOut();

  await expect(request).rejects.toThrow('Please log in again.');
  expect(server.count('POST /refresh')).toBe(0);
  expect(useSession.getState().status).toBe('out');
});

test('a wrong password is told, and the first problem of a form', async () => {
  fakeServer({
    'POST /login': () => ({ status: 401, body: { message: 'Invalid credentials' } }),
    'PUT /x': () => ({ status: 422, body: { message: 'Bad (and 1 more error)', errors: { name: ['Enter a name.'] } } }),
  });

  await expect(logIn('a@b.c', 'x')).rejects.toThrow('Invalid credentials');
  await expect(api('PUT', '/x', {})).rejects.toThrow('Enter a name.');
});
