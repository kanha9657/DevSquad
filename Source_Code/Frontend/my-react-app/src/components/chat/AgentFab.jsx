import { Link } from 'react-router-dom'
import AgentLogo from './AgentLogo'
import '../../styles/chat.css'

/** Floating assistant button (bottom-right) that opens the chat. */
export default function AgentFab() {
  return (
    <Link to="/citizen/submit" className="agent-fab" aria-label="Chat with Sahayak AI to file a grievance">
      <AgentLogo size={58} pulse />
      <span className="agent-fab-tip">Ask Sahayak AI</span>
    </Link>
  )
}
