import axios from 'axios'

const API_URL = import.meta.env.VITE_API_URL || '/api'

const publicApi = axios.create({
  baseURL: API_URL,
  timeout: 20000,
  headers: { 'Content-Type': 'application/json' },
})

export default publicApi
