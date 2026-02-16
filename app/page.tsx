'use client'

import { callAIAgent } from '@/lib/aiAgent'
import { useState, useRef, useEffect, useCallback } from 'react'
import { generateUUID } from '@/lib/utils'
import { IoSend, IoAdd, IoChatbubbleEllipses, IoMenu, IoClose, IoTrash, IoCopy, IoCheckmark, IoSparkles, IoChevronForward } from 'react-icons/io5'

// ─── Constants ───────────────────────────────────────────────────────────────

const CHAT_AGENT_ID = '6993114e25f124ed758773fb'

const THEME_VARS: React.CSSProperties & Record<string, string> = {
  '--background': '160 35% 96%',
  '--foreground': '160 35% 8%',
  '--card': '160 30% 99%',
  '--card-foreground': '160 35% 8%',
  '--primary': '160 85% 35%',
  '--primary-foreground': '0 0% 100%',
  '--secondary': '160 30% 93%',
  '--secondary-foreground': '160 35% 12%',
  '--accent': '45 95% 50%',
  '--muted': '160 25% 90%',
  '--muted-foreground': '160 25% 40%',
  '--border': '160 28% 88%',
  '--input': '160 25% 85%',
  '--ring': '160 85% 35%',
  '--sidebar-bg': '160 35% 97%',
  '--sidebar-border': '160 28% 90%',
  '--sidebar-primary': '160 85% 35%',
  '--sidebar-accent': '160 30% 92%',
} as React.CSSProperties & Record<string, string>

const SUGGESTED_STARTERS = [
  'Tell me something interesting about space',
  'Help me write a professional email',
  'Explain quantum computing simply',
  'What are some healthy meal ideas?',
  'Help me brainstorm creative project ideas',
]

// ─── Types ───────────────────────────────────────────────────────────────────

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: Date
}

interface Conversation {
  id: string
  title: string
  messages: ChatMessage[]
  sessionId: string
  timestamp: Date
}

// ─── Markdown Renderer ──────────────────────────────────────────────────────

function formatInline(text: string): React.ReactNode {
  // Handle **bold**, *italic*, `inline code`
  const parts: React.ReactNode[] = []
  let remaining = text
  let keyIndex = 0

  // Process inline code first
  const codeRegex = /`([^`]+)`/g
  const boldRegex = /\*\*(.+?)\*\*/g
  const italicRegex = /\*(.+?)\*/g

  // Simple sequential replacement
  const segments = remaining.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g)

  return segments.map((segment, i) => {
    if (segment.startsWith('`') && segment.endsWith('`') && segment.length > 2) {
      return (
        <code key={i} className="px-1.5 py-0.5 rounded font-mono text-xs" style={{ backgroundColor: 'hsl(160 25% 90%)', color: 'hsl(160 85% 28%)' }}>
          {segment.slice(1, -1)}
        </code>
      )
    }
    if (segment.startsWith('**') && segment.endsWith('**') && segment.length > 4) {
      return <strong key={i} className="font-semibold">{segment.slice(2, -2)}</strong>
    }
    if (segment.startsWith('*') && segment.endsWith('*') && segment.length > 2 && !segment.startsWith('**')) {
      return <em key={i}>{segment.slice(1, -1)}</em>
    }
    return segment
  })
}

function renderMarkdown(text: string): React.ReactNode {
  if (!text) return null

  const lines = text.split('\n')
  const elements: React.ReactNode[] = []
  let inCodeBlock = false
  let codeBlockContent: string[] = []
  let codeBlockLang = ''

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]

    // Code block toggle
    if (line.startsWith('```')) {
      if (inCodeBlock) {
        elements.push(
          <div key={i} className="my-2 rounded-lg overflow-hidden" style={{ backgroundColor: 'hsl(160 35% 10%)', border: '1px solid hsl(160 28% 25%)' }}>
            {codeBlockLang && (
              <div className="px-3 py-1 text-xs font-mono" style={{ color: 'hsl(160 25% 60%)', borderBottom: '1px solid hsl(160 28% 25%)' }}>
                {codeBlockLang}
              </div>
            )}
            <pre className="px-3 py-2 overflow-x-auto">
              <code className="text-xs font-mono leading-relaxed" style={{ color: 'hsl(160 30% 85%)' }}>
                {codeBlockContent.join('\n')}
              </code>
            </pre>
          </div>
        )
        codeBlockContent = []
        codeBlockLang = ''
        inCodeBlock = false
      } else {
        inCodeBlock = true
        codeBlockLang = line.slice(3).trim()
      }
      continue
    }

    if (inCodeBlock) {
      codeBlockContent.push(line)
      continue
    }

    // Headings
    if (line.startsWith('### ')) {
      elements.push(<h4 key={i} className="font-semibold text-sm mt-3 mb-1">{formatInline(line.slice(4))}</h4>)
      continue
    }
    if (line.startsWith('## ')) {
      elements.push(<h3 key={i} className="font-semibold text-base mt-3 mb-1">{formatInline(line.slice(3))}</h3>)
      continue
    }
    if (line.startsWith('# ')) {
      elements.push(<h2 key={i} className="font-bold text-lg mt-4 mb-2">{formatInline(line.slice(2))}</h2>)
      continue
    }

    // Unordered lists
    if (line.startsWith('- ') || line.startsWith('* ')) {
      elements.push(<li key={i} className="ml-4 list-disc text-sm leading-relaxed">{formatInline(line.slice(2))}</li>)
      continue
    }

    // Ordered lists
    if (/^\d+\.\s/.test(line)) {
      elements.push(<li key={i} className="ml-4 list-decimal text-sm leading-relaxed">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>)
      continue
    }

    // Empty lines
    if (!line.trim()) {
      elements.push(<div key={i} className="h-2" />)
      continue
    }

    // Paragraphs
    elements.push(<p key={i} className="text-sm leading-relaxed">{formatInline(line)}</p>)
  }

  return <div className="space-y-1">{elements}</div>
}

// ─── Typing Indicator ───────────────────────────────────────────────────────

function TypingIndicator() {
  return (
    <div className="flex items-start gap-3 px-4 py-2">
      <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style={{ backgroundColor: 'hsl(160 85% 35%)', color: 'white' }}>
        <IoSparkles size={14} />
      </div>
      <div className="rounded-2xl rounded-tl-sm px-4 py-3 max-w-[80%]" style={{ background: 'rgba(255,255,255,0.75)', backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)', border: '1px solid rgba(255,255,255,0.18)' }}>
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full animate-bounce" style={{ backgroundColor: 'hsl(160 85% 35%)', animationDelay: '0ms', animationDuration: '1.2s' }} />
          <span className="w-2 h-2 rounded-full animate-bounce" style={{ backgroundColor: 'hsl(160 85% 35%)', animationDelay: '150ms', animationDuration: '1.2s' }} />
          <span className="w-2 h-2 rounded-full animate-bounce" style={{ backgroundColor: 'hsl(160 85% 35%)', animationDelay: '300ms', animationDuration: '1.2s' }} />
        </div>
      </div>
    </div>
  )
}

// ─── Time Formatter ──────────────────────────────────────────────────────────

function formatTime(date: Date): string {
  const hours = date.getHours()
  const mins = date.getMinutes()
  const ampm = hours >= 12 ? 'PM' : 'AM'
  const h = hours % 12 || 12
  const m = mins < 10 ? '0' + mins : mins
  return `${h}:${m} ${ampm}`
}

function formatRelativeTime(date: Date, now: Date): string {
  const diffMs = now.getTime() - date.getTime()
  const diffMins = Math.floor(diffMs / 60000)
  if (diffMins < 1) return 'Just now'
  if (diffMins < 60) return `${diffMins}m ago`
  const diffHours = Math.floor(diffMins / 60)
  if (diffHours < 24) return `${diffHours}h ago`
  return formatTime(date)
}

// ─── Sidebar Conversation Item ──────────────────────────────────────────────

function ConversationItem({
  conversation,
  isActive,
  onSelect,
  onDelete,
  now,
}: {
  conversation: Conversation
  isActive: boolean
  onSelect: () => void
  onDelete: () => void
  now: Date
}) {
  const lastMessage = conversation.messages.length > 0
    ? conversation.messages[conversation.messages.length - 1]
    : null
  const preview = lastMessage
    ? lastMessage.content.slice(0, 50) + (lastMessage.content.length > 50 ? '...' : '')
    : 'No messages yet'

  return (
    <button
      onClick={onSelect}
      className="w-full text-left px-3 py-3 rounded-xl transition-all duration-200 group relative"
      style={{
        backgroundColor: isActive ? 'hsl(160 30% 92%)' : 'transparent',
        borderLeft: isActive ? '3px solid hsl(160 85% 35%)' : '3px solid transparent',
      }}
    >
      <div className="flex items-start gap-2.5">
        <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5" style={{ backgroundColor: isActive ? 'hsl(160 85% 35%)' : 'hsl(160 25% 90%)', color: isActive ? 'white' : 'hsl(160 25% 40%)' }}>
          <IoChatbubbleEllipses size={14} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium truncate" style={{ color: 'hsl(160 35% 8%)' }}>
              {conversation.title}
            </span>
            <span className="text-xs flex-shrink-0" style={{ color: 'hsl(160 25% 40%)' }}>
              {formatRelativeTime(conversation.timestamp, now)}
            </span>
          </div>
          <p className="text-xs mt-0.5 truncate" style={{ color: 'hsl(160 25% 40%)' }}>
            {preview}
          </p>
        </div>
      </div>
      <button
        onClick={(e) => { e.stopPropagation(); onDelete(); }}
        className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity duration-200 p-1 rounded-md hover:bg-red-50"
        style={{ color: 'hsl(0 60% 50%)' }}
        aria-label="Delete conversation"
      >
        <IoTrash size={13} />
      </button>
    </button>
  )
}

// ─── Chat Bubble ─────────────────────────────────────────────────────────────

function ChatBubble({ message, onCopy }: { message: ChatMessage; onCopy: (text: string) => void }) {
  const [copied, setCopied] = useState(false)
  const isUser = message.role === 'user'

  const handleCopy = () => {
    onCopy(message.content)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  if (isUser) {
    return (
      <div className="flex justify-end px-4 py-1.5 group">
        <div className="max-w-[75%] flex flex-col items-end">
          <div className="rounded-2xl rounded-br-sm px-4 py-2.5 shadow-md" style={{ background: 'linear-gradient(135deg, hsl(160 85% 35%) 0%, hsl(160 75% 30%) 100%)', color: 'white' }}>
            <p className="text-sm leading-relaxed whitespace-pre-wrap">{message.content}</p>
          </div>
          <span className="text-xs mt-1 px-1" style={{ color: 'hsl(160 25% 55%)' }}>
            {formatTime(message.timestamp)}
          </span>
        </div>
      </div>
    )
  }

  return (
    <div className="flex items-start gap-3 px-4 py-1.5 group">
      <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 mt-1 shadow-sm" style={{ backgroundColor: 'hsl(160 85% 35%)', color: 'white' }}>
        <IoSparkles size={14} />
      </div>
      <div className="max-w-[80%] flex flex-col">
        <div className="rounded-2xl rounded-tl-sm px-4 py-3 shadow-sm" style={{ background: 'rgba(255,255,255,0.78)', backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)', border: '1px solid rgba(255,255,255,0.22)', color: 'hsl(160 35% 8%)' }}>
          {renderMarkdown(message.content)}
        </div>
        <div className="flex items-center gap-2 mt-1 px-1">
          <span className="text-xs" style={{ color: 'hsl(160 25% 55%)' }}>
            {formatTime(message.timestamp)}
          </span>
          <button onClick={handleCopy} className="opacity-0 group-hover:opacity-100 transition-opacity duration-200 p-0.5 rounded" style={{ color: 'hsl(160 25% 50%)' }} aria-label="Copy message">
            {copied ? <IoCheckmark size={13} /> : <IoCopy size={13} />}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Empty State ─────────────────────────────────────────────────────────────

function EmptyState({ onStarterClick }: { onStarterClick: (text: string) => void }) {
  return (
    <div className="flex-1 flex items-center justify-center px-6">
      <div className="text-center max-w-md">
        <div className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-5 shadow-lg" style={{ background: 'linear-gradient(135deg, hsl(160 85% 35%) 0%, hsl(160 75% 28%) 100%)', color: 'white' }}>
          <IoChatbubbleEllipses size={28} />
        </div>
        <h2 className="text-2xl font-bold mb-2" style={{ color: 'hsl(160 35% 8%)', letterSpacing: '-0.01em' }}>
          Welcome to ChitChat
        </h2>
        <p className="text-sm mb-8 leading-relaxed" style={{ color: 'hsl(160 25% 40%)' }}>
          Start a conversation with your AI assistant. Ask questions, get creative help, or just have a friendly chat.
        </p>
        <div className="space-y-2.5">
          <p className="text-xs font-medium uppercase tracking-wider mb-3" style={{ color: 'hsl(160 25% 50%)' }}>
            Try asking
          </p>
          {SUGGESTED_STARTERS.map((starter, idx) => (
            <button
              key={idx}
              onClick={() => onStarterClick(starter)}
              className="w-full text-left px-4 py-3 rounded-xl text-sm transition-all duration-200 flex items-center gap-3 group"
              style={{ background: 'rgba(255,255,255,0.6)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)', border: '1px solid rgba(255,255,255,0.2)', color: 'hsl(160 35% 12%)' }}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.85)'; e.currentTarget.style.transform = 'translateX(4px)' }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.6)'; e.currentTarget.style.transform = 'translateX(0)' }}
            >
              <IoChevronForward size={14} style={{ color: 'hsl(160 85% 35%)' }} className="flex-shrink-0 transition-transform duration-200 group-hover:translate-x-0.5" />
              <span>{starter}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

// ─── Agent Status ────────────────────────────────────────────────────────────

function AgentStatusBar({ isActive }: { isActive: boolean }) {
  return (
    <div className="px-4 py-2.5 flex items-center gap-3" style={{ borderTop: '1px solid hsl(160 28% 90%)' }}>
      <div className="flex items-center gap-2 flex-1 min-w-0">
        <div className="w-6 h-6 rounded-md flex items-center justify-center flex-shrink-0" style={{ backgroundColor: 'hsl(160 30% 92%)', color: 'hsl(160 85% 35%)' }}>
          <IoSparkles size={12} />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-medium truncate" style={{ color: 'hsl(160 35% 12%)' }}>Chat Agent</p>
          <p className="text-xs truncate" style={{ color: 'hsl(160 25% 50%)' }}>GPT-4.1 via OpenAI</p>
        </div>
      </div>
      <div className="flex items-center gap-1.5 flex-shrink-0">
        <span className="relative flex h-2 w-2">
          {isActive && <span className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75" style={{ backgroundColor: 'hsl(45 95% 50%)' }} />}
          <span className="relative inline-flex rounded-full h-2 w-2" style={{ backgroundColor: isActive ? 'hsl(45 95% 50%)' : 'hsl(160 85% 45%)' }} />
        </span>
        <span className="text-xs" style={{ color: 'hsl(160 25% 50%)' }}>
          {isActive ? 'Processing' : 'Ready'}
        </span>
      </div>
    </div>
  )
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function Page() {
  // State
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null)
  const [inputValue, setInputValue] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [sampleDataOn, setSampleDataOn] = useState(false)
  const [currentTime, setCurrentTime] = useState<Date | null>(null)

  // Refs
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // Initialize current time on client only
  useEffect(() => {
    setCurrentTime(new Date())
    const interval = setInterval(() => setCurrentTime(new Date()), 60000)
    return () => clearInterval(interval)
  }, [])

  // Sample data
  useEffect(() => {
    if (sampleDataOn && conversations.length === 0) {
      const sampleSessionId = generateUUID()
      const now = new Date()
      const sampleConversation: Conversation = {
        id: generateUUID(),
        title: 'Tell me about space',
        sessionId: sampleSessionId,
        timestamp: now,
        messages: [
          {
            id: generateUUID(),
            role: 'user',
            content: 'Tell me something interesting about space',
            timestamp: new Date(now.getTime() - 120000),
          },
          {
            id: generateUUID(),
            role: 'assistant',
            content: '**Space is full of fascinating wonders!** Here are a few mind-blowing facts:\n\n### The Scale of the Universe\n- The observable universe is about **93 billion light-years** in diameter\n- There are more stars in the universe than grains of sand on all of Earth\'s beaches\n\n### Strange Phenomena\n1. **Neutron stars** are so dense that a teaspoon of their material would weigh about 6 billion tons\n2. There\'s a **giant cloud of alcohol** in space (Sagittarius B2) spanning 288 billion miles\n3. A day on Venus is longer than a year on Venus\n\n### The Sound of Space\nSpace is mostly silent, but NASA has converted electromagnetic waves from planets into audible sound -- and they\'re eerily beautiful.\n\nWould you like to dive deeper into any of these topics?',
            timestamp: new Date(now.getTime() - 60000),
          },
          {
            id: generateUUID(),
            role: 'user',
            content: 'Tell me more about neutron stars!',
            timestamp: new Date(now.getTime() - 30000),
          },
          {
            id: generateUUID(),
            role: 'assistant',
            content: '**Neutron stars** are one of the most extreme objects in the universe. Here\'s what makes them extraordinary:\n\n## Formation\nWhen a massive star (8-30 solar masses) runs out of fuel, it collapses in a **supernova explosion**. The core compresses so intensely that protons and electrons merge into neutrons.\n\n## Key Properties\n- **Size:** Only about 12 miles (20 km) in diameter -- roughly the size of a city\n- **Mass:** 1.4 to 2.1 times the mass of our Sun, packed into that tiny space\n- **Density:** A sugar-cube-sized amount weighs about `1 billion tons`\n- **Rotation:** Some spin up to **716 times per second** (millisecond pulsars)\n\n## Fun Fact\nThe gravitational pull on a neutron star\'s surface is about **2 billion times stronger** than Earth\'s gravity. If you dropped an object from 1 meter, it would hit the surface at around 7.2 million km/h!',
            timestamp: now,
          },
        ],
      }

      const sampleConversation2: Conversation = {
        id: generateUUID(),
        title: 'Help me write an email',
        sessionId: generateUUID(),
        timestamp: new Date(now.getTime() - 3600000),
        messages: [
          {
            id: generateUUID(),
            role: 'user',
            content: 'Help me write a professional email to my boss about working from home',
            timestamp: new Date(now.getTime() - 3600000),
          },
          {
            id: generateUUID(),
            role: 'assistant',
            content: 'Here\'s a professional email draft:\n\n---\n\n**Subject:** Request for Remote Work Arrangement\n\nDear [Manager\'s Name],\n\nI hope this message finds you well. I\'m writing to discuss the possibility of a remote work arrangement.\n\nOver the past few months, I\'ve noticed that many of my tasks can be effectively completed from home. I believe a flexible work setup would:\n\n- **Increase productivity** through fewer workplace distractions\n- **Improve work-life balance** leading to better overall performance\n- **Reduce commute time** allowing more focus on deliverables\n\nI\'d love to discuss this further at your convenience. I\'m happy to start with a trial period.\n\nBest regards,\n[Your Name]\n\n---\n\nWould you like me to adjust the tone or add specific details?',
            timestamp: new Date(now.getTime() - 3500000),
          },
        ],
      }

      setConversations([sampleConversation, sampleConversation2])
      setActiveConversationId(sampleConversation.id)
    }
    if (!sampleDataOn && conversations.length > 0) {
      // Only clear if all are sample conversations (no user-sent messages flagged)
      // For simplicity, clear all when toggling off
      setConversations([])
      setActiveConversationId(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sampleDataOn])

  // Derived state
  const activeConversation = conversations.find(c => c.id === activeConversationId) ?? null

  // Scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [activeConversation?.messages?.length, isLoading])

  // Auto-resize textarea
  const adjustTextarea = useCallback(() => {
    const ta = textareaRef.current
    if (ta) {
      ta.style.height = 'auto'
      ta.style.height = Math.min(ta.scrollHeight, 140) + 'px'
    }
  }, [])

  useEffect(() => {
    adjustTextarea()
  }, [inputValue, adjustTextarea])

  // ─── Handlers ────────────────────────────────────────────────────────────

  const createNewConversation = useCallback(() => {
    const newConv: Conversation = {
      id: generateUUID(),
      title: 'New Chat',
      messages: [],
      sessionId: generateUUID(),
      timestamp: new Date(),
    }
    setConversations(prev => [newConv, ...prev])
    setActiveConversationId(newConv.id)
    setInputValue('')
    setSidebarOpen(false)
  }, [])

  const deleteConversation = useCallback((convId: string) => {
    setConversations(prev => prev.filter(c => c.id !== convId))
    if (activeConversationId === convId) {
      setActiveConversationId(null)
    }
  }, [activeConversationId])

  const handleCopyMessage = useCallback((text: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {})
    }
  }, [])

  const sendMessage = useCallback(async (messageText?: string) => {
    const text = (messageText ?? inputValue).trim()
    if (!text || isLoading) return

    let currentConvId = activeConversationId
    let currentSessionId: string

    // If no active conversation, create one
    if (!currentConvId) {
      const newConv: Conversation = {
        id: generateUUID(),
        title: text.slice(0, 40) + (text.length > 40 ? '...' : ''),
        messages: [],
        sessionId: generateUUID(),
        timestamp: new Date(),
      }
      currentConvId = newConv.id
      currentSessionId = newConv.sessionId
      setConversations(prev => [newConv, ...prev])
      setActiveConversationId(currentConvId)
    } else {
      const conv = conversations.find(c => c.id === currentConvId)
      currentSessionId = conv?.sessionId ?? generateUUID()
    }

    const userMessage: ChatMessage = {
      id: generateUUID(),
      role: 'user',
      content: text,
      timestamp: new Date(),
    }

    // Add user message and update title if first message
    setConversations(prev =>
      prev.map(c => {
        if (c.id !== currentConvId) return c
        const isFirstMessage = c.messages.length === 0
        return {
          ...c,
          title: isFirstMessage ? text.slice(0, 40) + (text.length > 40 ? '...' : '') : c.title,
          messages: [...c.messages, userMessage],
          timestamp: new Date(),
        }
      })
    )
    setInputValue('')
    setIsLoading(true)

    try {
      const result = await callAIAgent(text, CHAT_AGENT_ID, {
        session_id: currentSessionId,
      })

      const agentReply =
        result?.response?.result?.response
        || result?.response?.message
        || 'Sorry, I could not process that request. Please try again.'

      const assistantMessage: ChatMessage = {
        id: generateUUID(),
        role: 'assistant',
        content: agentReply,
        timestamp: new Date(),
      }

      setConversations(prev =>
        prev.map(c => {
          if (c.id !== currentConvId) return c
          return {
            ...c,
            messages: [...c.messages, assistantMessage],
            timestamp: new Date(),
          }
        })
      )
    } catch (err) {
      const errorMessage: ChatMessage = {
        id: generateUUID(),
        role: 'assistant',
        content: 'Something went wrong while processing your request. Please try again in a moment.',
        timestamp: new Date(),
      }
      setConversations(prev =>
        prev.map(c => {
          if (c.id !== currentConvId) return c
          return {
            ...c,
            messages: [...c.messages, errorMessage],
            timestamp: new Date(),
          }
        })
      )
    } finally {
      setIsLoading(false)
    }
  }, [inputValue, isLoading, activeConversationId, conversations])

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage()
    }
  }

  const handleStarterClick = (text: string) => {
    sendMessage(text)
  }

  // ─── Render ──────────────────────────────────────────────────────────────

  const displayTime = currentTime ?? new Date()

  return (
    <div style={{ ...THEME_VARS, background: 'linear-gradient(135deg, hsl(160 40% 94%) 0%, hsl(180 35% 93%) 30%, hsl(160 35% 95%) 60%, hsl(140 40% 94%) 100%)' }} className="h-screen w-screen flex overflow-hidden font-sans" >

      {/* Mobile overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-30 bg-black/20 backdrop-blur-sm md:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* ─── Sidebar ──────────────────────────────────────────── */}
      <aside
        className={`fixed md:relative z-40 h-full flex flex-col transition-transform duration-300 ease-in-out ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} md:translate-x-0`}
        style={{
          width: '280px',
          minWidth: '280px',
          background: 'rgba(255, 255, 255, 0.65)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          borderRight: '1px solid hsl(160 28% 90%)',
        }}
      >
        {/* Sidebar header */}
        <div className="p-4 flex items-center justify-between" style={{ borderBottom: '1px solid hsl(160 28% 90%)' }}>
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg flex items-center justify-center shadow-sm" style={{ background: 'linear-gradient(135deg, hsl(160 85% 35%) 0%, hsl(160 75% 28%) 100%)', color: 'white' }}>
              <IoChatbubbleEllipses size={16} />
            </div>
            <span className="text-base font-semibold" style={{ color: 'hsl(160 35% 8%)', letterSpacing: '-0.01em' }}>
              ChitChat
            </span>
          </div>
          <button className="md:hidden p-1.5 rounded-lg transition-colors" style={{ color: 'hsl(160 25% 40%)' }} onClick={() => setSidebarOpen(false)} aria-label="Close sidebar">
            <IoClose size={20} />
          </button>
        </div>

        {/* New Chat button */}
        <div className="px-3 pt-3 pb-1">
          <button
            onClick={createNewConversation}
            className="w-full flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 shadow-sm"
            style={{ backgroundColor: 'hsl(160 85% 35%)', color: 'white' }}
            onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'hsl(160 85% 30%)'; e.currentTarget.style.transform = 'translateY(-1px)' }}
            onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'hsl(160 85% 35%)'; e.currentTarget.style.transform = 'translateY(0)' }}
          >
            <IoAdd size={18} />
            New Chat
          </button>
        </div>

        {/* Conversations list */}
        <div className="flex-1 overflow-y-auto px-2 py-2 space-y-0.5">
          {conversations.length === 0 ? (
            <div className="text-center py-10 px-4">
              <IoChatbubbleEllipses size={28} style={{ color: 'hsl(160 25% 78%)' }} className="mx-auto mb-3" />
              <p className="text-xs" style={{ color: 'hsl(160 25% 55%)' }}>
                No conversations yet.
              </p>
              <p className="text-xs mt-1" style={{ color: 'hsl(160 25% 65%)' }}>
                Start chatting to see history here.
              </p>
            </div>
          ) : (
            conversations.map(conv => (
              <ConversationItem
                key={conv.id}
                conversation={conv}
                isActive={conv.id === activeConversationId}
                onSelect={() => { setActiveConversationId(conv.id); setSidebarOpen(false) }}
                onDelete={() => deleteConversation(conv.id)}
                now={displayTime}
              />
            ))
          )}
        </div>

        {/* Sample Data Toggle */}
        <div className="px-4 py-3" style={{ borderTop: '1px solid hsl(160 28% 90%)' }}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium" style={{ color: 'hsl(160 25% 40%)' }}>Sample Data</span>
            <button
              onClick={() => setSampleDataOn(prev => !prev)}
              className="relative w-10 h-5 rounded-full transition-colors duration-200"
              style={{ backgroundColor: sampleDataOn ? 'hsl(160 85% 35%)' : 'hsl(160 25% 82%)' }}
              aria-label="Toggle sample data"
            >
              <span
                className="absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow-sm transition-transform duration-200"
                style={{ transform: sampleDataOn ? 'translateX(20px)' : 'translateX(0)' }}
              />
            </button>
          </div>
        </div>

        {/* Agent Status */}
        <AgentStatusBar isActive={isLoading} />
      </aside>

      {/* ─── Main Chat Area ───────────────────────────────────── */}
      <main className="flex-1 flex flex-col h-full min-w-0">
        {/* Chat header */}
        <header className="flex items-center gap-3 px-4 py-3 flex-shrink-0" style={{ background: 'rgba(255,255,255,0.5)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)', borderBottom: '1px solid hsl(160 28% 90%)' }}>
          <button className="md:hidden p-1.5 rounded-lg transition-colors" style={{ color: 'hsl(160 35% 8%)' }} onClick={() => setSidebarOpen(true)} aria-label="Open sidebar">
            <IoMenu size={22} />
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="text-sm font-semibold truncate" style={{ color: 'hsl(160 35% 8%)', letterSpacing: '-0.01em' }}>
              {activeConversation?.title ?? 'ChitChat'}
            </h1>
            <p className="text-xs" style={{ color: 'hsl(160 25% 50%)' }}>
              {activeConversation ? `${activeConversation.messages.length} messages` : 'AI-powered chat assistant'}
            </p>
          </div>
          {activeConversation && (
            <div className="flex items-center gap-1.5 flex-shrink-0">
              <span className="relative flex h-2 w-2">
                <span className="relative inline-flex rounded-full h-2 w-2" style={{ backgroundColor: 'hsl(160 85% 45%)' }} />
              </span>
              <span className="text-xs" style={{ color: 'hsl(160 25% 50%)' }}>Online</span>
            </div>
          )}
        </header>

        {/* Messages area */}
        <div className="flex-1 overflow-y-auto">
          {!activeConversation || activeConversation.messages.length === 0 ? (
            <EmptyState onStarterClick={handleStarterClick} />
          ) : (
            <div className="py-4 space-y-1">
              {Array.isArray(activeConversation?.messages) && activeConversation.messages.map(msg => (
                <ChatBubble key={msg.id} message={msg} onCopy={handleCopyMessage} />
              ))}
              {isLoading && <TypingIndicator />}
              <div ref={messagesEndRef} />
            </div>
          )}
          {(!activeConversation || activeConversation.messages.length === 0) && <div ref={messagesEndRef} />}
        </div>

        {/* Input bar */}
        <div className="flex-shrink-0 px-3 pb-3 pt-2 md:px-6 md:pb-4">
          <div
            className="flex items-end gap-2 rounded-2xl px-4 py-2.5 shadow-lg"
            style={{
              background: 'rgba(255,255,255,0.78)',
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
              border: '1px solid rgba(255,255,255,0.22)',
            }}
          >
            <textarea
              ref={textareaRef}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Type a message..."
              rows={1}
              className="flex-1 resize-none bg-transparent outline-none text-sm leading-relaxed placeholder:text-sm"
              style={{
                color: 'hsl(160 35% 8%)',
                maxHeight: '140px',
                lineHeight: '1.55',
              }}
              disabled={isLoading}
            />
            <button
              onClick={() => sendMessage()}
              disabled={!inputValue.trim() || isLoading}
              className="flex-shrink-0 w-9 h-9 rounded-xl flex items-center justify-center transition-all duration-200 shadow-sm"
              style={{
                backgroundColor: inputValue.trim() && !isLoading ? 'hsl(160 85% 35%)' : 'hsl(160 25% 85%)',
                color: inputValue.trim() && !isLoading ? 'white' : 'hsl(160 25% 60%)',
                cursor: inputValue.trim() && !isLoading ? 'pointer' : 'not-allowed',
              }}
              aria-label="Send message"
            >
              {isLoading ? (
                <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              ) : (
                <IoSend size={16} />
              )}
            </button>
          </div>
          <p className="text-center text-xs mt-2" style={{ color: 'hsl(160 25% 65%)' }}>
            Press Enter to send, Shift+Enter for new line
          </p>
        </div>
      </main>
    </div>
  )
}
