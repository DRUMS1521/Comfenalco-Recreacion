import api from './api'

export const loginRequest = (username, password) =>
  api.post('/auth/login', { username, password })

export const getMeRequest = () =>
  api.get('/auth/me')

export const logoutRequest = () =>
  api.post('/auth/logout')

export const cambiarPasswordRequest = (password_actual, password_nueva) =>
  api.post('/auth/cambiar-password', { password_actual, password_nueva })
