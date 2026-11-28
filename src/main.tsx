import { createRoot } from 'react-dom/client'
import { GameApp } from './game-app'
import './style.css'

createRoot(document.getElementById('app')!).render(<GameApp />)
