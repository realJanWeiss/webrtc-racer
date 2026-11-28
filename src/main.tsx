import { createRoot } from 'react-dom/client'
import { GameApp } from './game-app'
import './global.css'

createRoot(document.getElementById('app')!).render(<GameApp />)
