import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
const localApp = 'http://127.0.0.1:18080'
export default defineConfig({plugins:[react()],server:{proxy:{'/api':localApp,'/ws':{target:'ws://127.0.0.1:18080',ws:true},'/hls':localApp}}})
