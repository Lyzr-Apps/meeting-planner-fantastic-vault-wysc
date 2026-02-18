'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import { useLyzrAgentEvents } from '@/lib/lyzrAgentEvents'
import { AgentActivityPanel } from '@/components/AgentActivityPanel'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import { Input } from '@/components/ui/input'
import {
  RiCalendarLine,
  RiCalendarEventLine,
  RiChat3Line,
  RiHistoryLine,
  RiSendPlaneFill,
  RiTimeLine,
  RiGroupLine,
  RiVideoOnLine,
  RiCheckLine,
  RiCloseLine,
  RiDeleteBinLine,
  RiSearchLine,
  RiMenuLine,
  RiRefreshLine,
  RiUserLine,
  RiInformationLine,
} from 'react-icons/ri'

// ---- Constants ----
const AGENT_ID = '6995d4db52d8ff051e70f63a'

// ---- Types ----
interface MeetingDetails {
  title: string | null
  date: string | null
  time: string | null
  duration: string | null
  attendees: string[]
  meet_link: string | null
  event_id: string | null
}

interface TimeSlot {
  date: string
  start_time: string
  end_time: string
}

interface AgentResult {
  message: string
  meeting_details: MeetingDetails
  available_slots: TimeSlot[]
  action_type: 'schedule' | 'find' | 'cancel' | 'remove_attendee' | 'list_availability' | 'general'
}

interface ChatMessage {
  id: string
  role: 'user' | 'agent'
  content: string
  timestamp: Date
  agentResult?: AgentResult
  error?: boolean
}

interface StoredMeeting {
  id: string
  title: string
  date: string | null
  time: string | null
  duration: string | null
  attendees: string[]
  meet_link: string | null
  event_id: string | null
  status: 'upcoming' | 'past'
}

// ---- Response Parser ----
function parseAgentResponse(apiResult: any): AgentResult | null {
  try {
    const res = apiResult?.response?.result
    if (res && typeof res.message === 'string') {
      return {
        message: res.message,
        meeting_details: res.meeting_details || { title: null, date: null, time: null, duration: null, attendees: [], meet_link: null, event_id: null },
        available_slots: Array.isArray(res.available_slots) ? res.available_slots : [],
        action_type: res.action_type || 'general',
      }
    }

    if (apiResult?.raw_response) {
      try {
        const raw = typeof apiResult.raw_response === 'string' ? JSON.parse(apiResult.raw_response) : apiResult.raw_response
        const innerResult = raw?.result
        if (innerResult && typeof innerResult.message === 'string') {
          return {
            message: innerResult.message,
            meeting_details: innerResult.meeting_details || { title: null, date: null, time: null, duration: null, attendees: [], meet_link: null, event_id: null },
            available_slots: Array.isArray(innerResult.available_slots) ? innerResult.available_slots : [],
            action_type: innerResult.action_type || 'general',
          }
        }
      } catch { /* ignore */ }
    }

    if (apiResult?.response?.message) {
      return {
        message: apiResult.response.message,
        meeting_details: { title: null, date: null, time: null, duration: null, attendees: [], meet_link: null, event_id: null },
        available_slots: [],
        action_type: 'general',
      }
    }

    const textMsg = apiResult?.response?.result?.text || apiResult?.response?.message || ''
    if (textMsg) {
      return {
        message: textMsg,
        meeting_details: { title: null, date: null, time: null, duration: null, attendees: [], meet_link: null, event_id: null },
        available_slots: [],
        action_type: 'general',
      }
    }

    return null
  } catch {
    return null
  }
}

// ---- Markdown Renderer ----
function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold">{part}</strong>
    ) : (
      <span key={i}>{part}</span>
    )
  )
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-1.5">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return <h4 key={i} className="font-semibold text-sm mt-3 mb-1">{line.slice(4)}</h4>
        if (line.startsWith('## '))
          return <h3 key={i} className="font-semibold text-base mt-3 mb-1">{line.slice(3)}</h3>
        if (line.startsWith('# '))
          return <h2 key={i} className="font-bold text-lg mt-4 mb-2">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* '))
          return <li key={i} className="ml-4 list-disc text-sm">{formatInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line))
          return <li key={i} className="ml-4 list-decimal text-sm">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={i} className="h-1" />
        return <p key={i} className="text-sm leading-relaxed">{formatInline(line)}</p>
      })}
    </div>
  )
}

// ---- Helper: has meeting details ----
function hasMeetingDetails(md: MeetingDetails | null | undefined): boolean {
  if (!md) return false
  return !!(md.title || md.date || md.time || md.duration || md.meet_link || md.event_id || (Array.isArray(md.attendees) && md.attendees.length > 0))
}

// ---- Sample Data ----
const SAMPLE_MESSAGES: ChatMessage[] = [
  {
    id: 'sample-1',
    role: 'user',
    content: 'Check my availability tomorrow afternoon',
    timestamp: new Date(Date.now() - 300000),
  },
  {
    id: 'sample-2',
    role: 'agent',
    content: '',
    timestamp: new Date(Date.now() - 290000),
    agentResult: {
      message: 'I found 2 available time slots for tomorrow afternoon.',
      meeting_details: { title: null, date: null, time: null, duration: null, attendees: [], meet_link: null, event_id: null },
      available_slots: [
        { date: '2026-02-19', start_time: '13:00', end_time: '14:00' },
        { date: '2026-02-19', start_time: '15:30', end_time: '17:00' },
      ],
      action_type: 'list_availability',
    },
  },
  {
    id: 'sample-3',
    role: 'user',
    content: 'Schedule a team standup at 1 PM tomorrow with alice@company.com and bob@company.com',
    timestamp: new Date(Date.now() - 200000),
  },
  {
    id: 'sample-4',
    role: 'agent',
    content: '',
    timestamp: new Date(Date.now() - 190000),
    agentResult: {
      message: 'Your meeting has been scheduled successfully! Here are the details:',
      meeting_details: {
        title: 'Team Standup',
        date: '2026-02-19',
        time: '13:00',
        duration: '30 minutes',
        attendees: ['alice@company.com', 'bob@company.com'],
        meet_link: 'https://meet.google.com/abc-defg-hij',
        event_id: 'evt_sample_123',
      },
      available_slots: [],
      action_type: 'schedule',
    },
  },
  {
    id: 'sample-5',
    role: 'user',
    content: 'Find my meeting with the design team',
    timestamp: new Date(Date.now() - 100000),
  },
  {
    id: 'sample-6',
    role: 'agent',
    content: '',
    timestamp: new Date(Date.now() - 90000),
    agentResult: {
      message: 'I found the following meeting:',
      meeting_details: {
        title: 'Design Team Sync',
        date: '2026-02-20',
        time: '10:00',
        duration: '45 minutes',
        attendees: ['designer1@company.com', 'designer2@company.com', 'pm@company.com'],
        meet_link: 'https://meet.google.com/xyz-uvwx-rst',
        event_id: 'evt_sample_456',
      },
      available_slots: [],
      action_type: 'find',
    },
  },
]

const SAMPLE_MEETINGS: StoredMeeting[] = [
  {
    id: 'sm-1',
    title: 'Team Standup',
    date: '2026-02-19',
    time: '13:00',
    duration: '30 minutes',
    attendees: ['alice@company.com', 'bob@company.com'],
    meet_link: 'https://meet.google.com/abc-defg-hij',
    event_id: 'evt_sample_123',
    status: 'upcoming',
  },
  {
    id: 'sm-2',
    title: 'Design Team Sync',
    date: '2026-02-20',
    time: '10:00',
    duration: '45 minutes',
    attendees: ['designer1@company.com', 'designer2@company.com', 'pm@company.com'],
    meet_link: 'https://meet.google.com/xyz-uvwx-rst',
    event_id: 'evt_sample_456',
    status: 'upcoming',
  },
  {
    id: 'sm-3',
    title: 'Sprint Retrospective',
    date: '2026-02-17',
    time: '14:00',
    duration: '60 minutes',
    attendees: ['team@company.com'],
    meet_link: null,
    event_id: 'evt_sample_789',
    status: 'past',
  },
]

// ---- Sub-components ----

function TypingIndicator() {
  return (
    <div className="flex items-center gap-1.5 px-4 py-3">
      <div className="w-2 h-2 rounded-full bg-muted-foreground/50 animate-bounce" style={{ animationDelay: '0ms' }} />
      <div className="w-2 h-2 rounded-full bg-muted-foreground/50 animate-bounce" style={{ animationDelay: '150ms' }} />
      <div className="w-2 h-2 rounded-full bg-muted-foreground/50 animate-bounce" style={{ animationDelay: '300ms' }} />
    </div>
  )
}

function EventSummaryCard({
  details,
  actionType,
  onCancel,
}: {
  details: MeetingDetails
  actionType: string
  onCancel?: (eventId: string) => void
}) {
  const attendees = Array.isArray(details?.attendees) ? details.attendees : []
  return (
    <Card className="mt-3 bg-white/75 backdrop-blur-md border border-border/60 shadow-md overflow-hidden">
      <CardHeader className="pb-3 pt-4 px-4">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <RiCalendarEventLine className="w-4 h-4 text-primary" />
            {details?.title ?? 'Meeting'}
          </CardTitle>
          {actionType === 'schedule' && (
            <Badge variant="default" className="bg-emerald-500/90 text-white text-[10px] px-2 py-0.5 flex items-center gap-1">
              <RiCheckLine className="w-3 h-3" /> Created
            </Badge>
          )}
          {actionType === 'find' && (
            <Badge variant="secondary" className="text-[10px] px-2 py-0.5">Found</Badge>
          )}
          {actionType === 'cancel' && (
            <Badge variant="destructive" className="text-[10px] px-2 py-0.5">Cancelled</Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4 space-y-3">
        <div className="grid grid-cols-2 gap-3 text-sm">
          {details?.date && (
            <div className="flex items-center gap-2 text-muted-foreground">
              <RiCalendarLine className="w-3.5 h-3.5 shrink-0" />
              <span>{details.date}</span>
            </div>
          )}
          {details?.time && (
            <div className="flex items-center gap-2 text-muted-foreground">
              <RiTimeLine className="w-3.5 h-3.5 shrink-0" />
              <span>{details.time}</span>
            </div>
          )}
          {details?.duration && (
            <div className="flex items-center gap-2 text-muted-foreground col-span-2">
              <RiHistoryLine className="w-3.5 h-3.5 shrink-0" />
              <span>{details.duration}</span>
            </div>
          )}
        </div>

        {attendees.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium">
              <RiGroupLine className="w-3.5 h-3.5" />
              Attendees
            </div>
            <div className="flex flex-wrap gap-1.5">
              {attendees.map((email, idx) => (
                <Badge key={idx} variant="outline" className="text-[11px] px-2 py-0.5 font-normal bg-secondary/50">
                  <RiUserLine className="w-3 h-3 mr-1 opacity-60" />
                  {email}
                </Badge>
              ))}
            </div>
          </div>
        )}

        {details?.event_id && (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <RiInformationLine className="w-3 h-3 opacity-60" />
            <span className="truncate">ID: {details.event_id}</span>
          </div>
        )}

        <div className="flex items-center gap-2 pt-1">
          {details?.meet_link && (
            <a
              href={details.meet_link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/90 hover:bg-emerald-600 text-white text-xs font-medium transition-colors"
            >
              <RiVideoOnLine className="w-3.5 h-3.5" />
              Join Google Meet
            </a>
          )}
          {details?.event_id && onCancel && actionType !== 'cancel' && (
            <Button
              variant="outline"
              size="sm"
              className="text-xs h-8 text-destructive border-destructive/30 hover:bg-destructive/10"
              onClick={() => onCancel(details.event_id!)}
            >
              <RiDeleteBinLine className="w-3.5 h-3.5 mr-1" />
              Cancel
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

function TimeSlotChips({
  slots,
  onSelect,
}: {
  slots: TimeSlot[]
  onSelect: (slot: TimeSlot) => void
}) {
  const safeSlots = Array.isArray(slots) ? slots : []
  if (safeSlots.length === 0) return null
  return (
    <div className="mt-3 space-y-2">
      <p className="text-xs text-muted-foreground font-medium">Available time slots (click to select):</p>
      <div className="flex flex-wrap gap-2">
        {safeSlots.map((slot, idx) => (
          <button
            key={idx}
            onClick={() => onSelect(slot)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-white/60 backdrop-blur-sm hover:bg-accent hover:border-primary/30 transition-all duration-200 text-xs font-medium text-foreground shadow-sm hover:shadow-md cursor-pointer"
          >
            <RiCalendarLine className="w-3.5 h-3.5 text-primary/70" />
            <span>{slot.date}</span>
            <Separator orientation="vertical" className="h-3 mx-0.5" />
            <RiTimeLine className="w-3.5 h-3.5 text-primary/70" />
            <span>{slot.start_time} - {slot.end_time}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

function SuggestionChips({ onSelect }: { onSelect: (text: string) => void }) {
  const suggestions = [
    'Schedule a meeting',
    'Check my availability',
    "Show today's meetings",
    'Find a meeting',
  ]
  return (
    <div className="flex flex-wrap gap-2 mt-4 justify-center">
      {suggestions.map((s) => (
        <button
          key={s}
          onClick={() => onSelect(s)}
          className="px-4 py-2 rounded-xl border border-border bg-white/50 backdrop-blur-sm hover:bg-accent hover:border-primary/20 transition-all duration-200 text-sm text-foreground shadow-sm hover:shadow-md cursor-pointer"
        >
          {s}
        </button>
      ))}
    </div>
  )
}

function WelcomeMessage({ onSuggestion }: { onSuggestion: (text: string) => void }) {
  return (
    <div className="flex flex-col items-center justify-center h-full text-center px-6 py-16">
      <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mb-6">
        <RiCalendarEventLine className="w-8 h-8 text-primary" />
      </div>
      <h2 className="text-xl font-semibold text-foreground mb-2" style={{ letterSpacing: '-0.01em' }}>
        Welcome to MeetSync
      </h2>
      <p className="text-sm text-muted-foreground max-w-md leading-relaxed mb-1">
        I am your meeting planning assistant. I can help you schedule meetings, check availability, and manage your calendar.
      </p>
      <SuggestionChips onSelect={onSuggestion} />
    </div>
  )
}

function MeetingHistoryView({
  meetings,
  searchQuery,
  onSearchChange,
  onMeetingClick,
}: {
  meetings: StoredMeeting[]
  searchQuery: string
  onSearchChange: (v: string) => void
  onMeetingClick: (meeting: StoredMeeting) => void
}) {
  const safeMeetings = Array.isArray(meetings) ? meetings : []
  const filtered = safeMeetings.filter((m) =>
    (m.title ?? '').toLowerCase().includes(searchQuery.toLowerCase()) ||
    (m.date ?? '').includes(searchQuery)
  )

  return (
    <div className="flex flex-col h-full">
      <div className="px-5 pt-5 pb-3">
        <h2 className="text-lg font-semibold text-foreground mb-3" style={{ letterSpacing: '-0.01em' }}>
          Meeting History
        </h2>
        <div className="relative">
          <RiSearchLine className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search meetings..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="pl-9 bg-white/60 backdrop-blur-sm border-border/60"
          />
        </div>
      </div>
      <ScrollArea className="flex-1 px-5">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <RiCalendarLine className="w-10 h-10 text-muted-foreground/40 mb-3" />
            <p className="text-sm text-muted-foreground">No meetings found</p>
            <p className="text-xs text-muted-foreground/60 mt-1">Meetings from your conversations will appear here</p>
          </div>
        ) : (
          <div className="space-y-3 pb-5">
            {filtered.map((meeting) => {
              const attendeesList = Array.isArray(meeting.attendees) ? meeting.attendees : []
              return (
                <Card
                  key={meeting.id}
                  className="bg-white/70 backdrop-blur-sm border-border/50 shadow-sm hover:shadow-md transition-all duration-200 cursor-pointer"
                  onClick={() => onMeetingClick(meeting)}
                >
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between mb-2">
                      <h3 className="text-sm font-semibold text-foreground truncate max-w-[200px]">{meeting.title}</h3>
                      <Badge
                        variant={meeting.status === 'upcoming' ? 'default' : 'secondary'}
                        className={`text-[10px] px-1.5 py-0 shrink-0 ml-2 ${meeting.status === 'upcoming' ? 'bg-emerald-500/90 text-white' : ''}`}
                      >
                        {meeting.status === 'upcoming' ? 'Upcoming' : 'Past'}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      {meeting.date && (
                        <span className="flex items-center gap-1">
                          <RiCalendarLine className="w-3 h-3" />
                          {meeting.date}
                        </span>
                      )}
                      {meeting.time && (
                        <span className="flex items-center gap-1">
                          <RiTimeLine className="w-3 h-3" />
                          {meeting.time}
                        </span>
                      )}
                      {attendeesList.length > 0 && (
                        <span className="flex items-center gap-1">
                          <RiGroupLine className="w-3 h-3" />
                          {attendeesList.length}
                        </span>
                      )}
                    </div>
                    {meeting.duration && (
                      <div className="flex items-center gap-1 text-xs text-muted-foreground/70 mt-1.5">
                        <RiHistoryLine className="w-3 h-3" />
                        {meeting.duration}
                      </div>
                    )}
                  </CardContent>
                </Card>
              )
            })}
          </div>
        )}
      </ScrollArea>
    </div>
  )
}

// ---- Main Component ----
export default function Page() {
  // Session
  const [sessionId] = useState(() => {
    if (typeof window !== 'undefined') {
      const stored = sessionStorage.getItem('meetsync_session')
      if (stored) return stored
      const id = 'ms_' + Math.random().toString(36).slice(2, 11) + Date.now().toString(36)
      sessionStorage.setItem('meetsync_session', id)
      return id
    }
    return 'ms_' + Math.random().toString(36).slice(2, 11)
  })

  // Agent Events
  const agentActivity = useLyzrAgentEvents(sessionId)

  // State
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [inputValue, setInputValue] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [activeView, setActiveView] = useState<'chat' | 'history'>('chat')
  const [meetings, setMeetings] = useState<StoredMeeting[]>([])
  const [historySearch, setHistorySearch] = useState('')
  const [sampleMode, setSampleMode] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)
  const [showActivityPanel, setShowActivityPanel] = useState(false)

  const messagesEndRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // Derived data
  const displayMessages = sampleMode ? SAMPLE_MESSAGES : messages
  const displayMeetings = sampleMode ? SAMPLE_MEETINGS : meetings

  // Scroll to bottom
  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [])

  useEffect(() => {
    scrollToBottom()
  }, [displayMessages, isLoading, scrollToBottom])

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
      const scrollH = textareaRef.current.scrollHeight
      textareaRef.current.style.height = Math.min(scrollH, 96) + 'px'
    }
  }, [inputValue])

  // Store meeting from agent response
  const storeMeeting = useCallback((details: MeetingDetails, actionType: string) => {
    if (!hasMeetingDetails(details)) return
    if (actionType === 'cancel') return
    const now = new Date()
    let status: 'upcoming' | 'past' = 'upcoming'
    if (details.date) {
      const meetDate = new Date(details.date)
      status = meetDate >= now ? 'upcoming' : 'past'
    }
    const newMeeting: StoredMeeting = {
      id: 'mtg_' + Date.now().toString(36),
      title: details.title ?? 'Untitled Meeting',
      date: details.date,
      time: details.time,
      duration: details.duration,
      attendees: Array.isArray(details.attendees) ? details.attendees : [],
      meet_link: details.meet_link,
      event_id: details.event_id,
      status,
    }
    setMeetings((prev) => [newMeeting, ...prev])
  }, [])

  // Send message
  const sendMessage = useCallback(async (text: string) => {
    if (!text.trim() || isLoading) return

    const userMsg: ChatMessage = {
      id: 'msg_' + Date.now().toString(36),
      role: 'user',
      content: text.trim(),
      timestamp: new Date(),
    }
    setMessages((prev) => [...prev, userMsg])
    setInputValue('')
    setIsLoading(true)
    setActiveAgentId(AGENT_ID)

    try {
      const result = await callAIAgent(text.trim(), AGENT_ID, { session_id: sessionId })
      const parsed = parseAgentResponse(result)

      if (parsed) {
        const agentMsg: ChatMessage = {
          id: 'msg_' + Date.now().toString(36) + '_a',
          role: 'agent',
          content: parsed.message,
          timestamp: new Date(),
          agentResult: parsed,
        }
        setMessages((prev) => [...prev, agentMsg])

        if (hasMeetingDetails(parsed.meeting_details)) {
          storeMeeting(parsed.meeting_details, parsed.action_type)
        }
      } else {
        const errMsg: ChatMessage = {
          id: 'msg_' + Date.now().toString(36) + '_e',
          role: 'agent',
          content: 'I received your request but could not parse the response. Please try again.',
          timestamp: new Date(),
          error: true,
        }
        setMessages((prev) => [...prev, errMsg])
      }
    } catch {
      const errMsg: ChatMessage = {
        id: 'msg_' + Date.now().toString(36) + '_err',
        role: 'agent',
        content: 'Something went wrong while connecting to the server. Please try again.',
        timestamp: new Date(),
        error: true,
      }
      setMessages((prev) => [...prev, errMsg])
    } finally {
      setIsLoading(false)
      setActiveAgentId(null)
    }
  }, [isLoading, sessionId, storeMeeting])

  // Handle slot selection
  const handleSlotSelect = useCallback((slot: TimeSlot) => {
    const msg = `Schedule a meeting on ${slot.date} from ${slot.start_time} to ${slot.end_time}`
    sendMessage(msg)
  }, [sendMessage])

  // Handle cancel meeting
  const handleCancelMeeting = useCallback((eventId: string) => {
    const msg = `Cancel the meeting with event ID ${eventId}`
    sendMessage(msg)
  }, [sendMessage])

  // Handle meeting history click
  const handleMeetingClick = useCallback((meeting: StoredMeeting) => {
    setActiveView('chat')
    setSidebarOpen(false)
    const msg = `Find the meeting "${meeting.title}" on ${meeting.date ?? 'unknown date'}`
    setInputValue(msg)
  }, [])

  // Handle input submit
  const handleSubmit = useCallback(() => {
    if (sampleMode) return
    sendMessage(inputValue)
  }, [inputValue, sampleMode, sendMessage])

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
  }, [handleSubmit])

  return (
    <div className="h-screen w-screen flex overflow-hidden font-sans" style={{ background: 'linear-gradient(135deg, hsl(210, 20%, 97%) 0%, hsl(220, 25%, 95%) 35%, hsl(200, 20%, 96%) 70%, hsl(230, 15%, 97%) 100%)', letterSpacing: '-0.01em', lineHeight: '1.55' }}>
      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/20 backdrop-blur-sm z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 w-[260px] flex flex-col border-r border-border/60 backdrop-blur-md transition-transform duration-300 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
        style={{ background: 'hsl(210, 40%, 97%)' }}
      >
        {/* Logo */}
        <div className="flex items-center gap-2.5 px-5 pt-5 pb-4">
          <div className="w-9 h-9 rounded-xl bg-primary flex items-center justify-center shadow-md">
            <RiCalendarLine className="w-5 h-5 text-primary-foreground" />
          </div>
          <span className="text-lg font-semibold text-foreground">MeetSync</span>
        </div>

        <Separator className="mx-4 bg-border/50" />

        {/* Nav */}
        <nav className="flex flex-col gap-1 px-3 pt-4">
          <button
            onClick={() => { setActiveView('chat'); setSidebarOpen(false) }}
            className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 ${activeView === 'chat' ? 'bg-accent text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground hover:bg-accent/50'}`}
          >
            <RiChat3Line className="w-4 h-4" />
            Chat
          </button>
          <button
            onClick={() => { setActiveView('history'); setSidebarOpen(false) }}
            className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 ${activeView === 'history' ? 'bg-accent text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground hover:bg-accent/50'}`}
          >
            <RiHistoryLine className="w-4 h-4" />
            Meeting History
            {displayMeetings.length > 0 && (
              <Badge variant="secondary" className="ml-auto text-[10px] px-1.5 py-0">{displayMeetings.length}</Badge>
            )}
          </button>
        </nav>

        {/* Spacer */}
        <div className="flex-1" />

        {/* Agent Info */}
        <div className="px-4 pb-4">
          <Card className="bg-white/50 backdrop-blur-sm border-border/40 shadow-sm">
            <CardContent className="p-3 space-y-2">
              <div className="flex items-center gap-2">
                <div className={`w-2 h-2 rounded-full shrink-0 ${activeAgentId ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'}`} />
                <span className="text-xs font-medium text-foreground truncate">Meeting Planner Agent</span>
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Manages scheduling, availability checks, and calendar events with Google Calendar integration.
              </p>
              {activeAgentId && (
                <div className="flex items-center gap-1.5 text-[11px] text-primary">
                  <div className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
                  Processing request...
                </div>
              )}
              <button
                onClick={() => setShowActivityPanel((p) => !p)}
                className="flex items-center gap-1.5 text-[11px] text-muted-foreground hover:text-foreground transition-colors pt-1"
              >
                <RiInformationLine className="w-3 h-3" />
                {showActivityPanel ? 'Hide' : 'Show'} Agent Activity
              </button>
            </CardContent>
          </Card>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 relative">
        {/* Header */}
        <header className="flex items-center justify-between px-4 lg:px-6 py-3 border-b border-border/40 bg-white/40 backdrop-blur-md shrink-0">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 rounded-lg hover:bg-accent transition-colors"
            >
              <RiMenuLine className="w-5 h-5 text-foreground" />
            </button>
            <h1 className="text-base font-semibold text-foreground">
              {activeView === 'chat' ? 'MeetSync' : 'Meeting History'}
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground hidden sm:inline">Sample Data</span>
              <Switch checked={sampleMode} onCheckedChange={setSampleMode} />
            </div>
            <Badge variant="outline" className="text-[11px] px-2.5 py-0.5 bg-white/60 backdrop-blur-sm border-border/50 hidden sm:flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" />
              Calendar Connected
            </Badge>
          </div>
        </header>

        {/* Content Area */}
        {activeView === 'history' ? (
          <MeetingHistoryView
            meetings={displayMeetings}
            searchQuery={historySearch}
            onSearchChange={setHistorySearch}
            onMeetingClick={handleMeetingClick}
          />
        ) : (
          <div className="flex-1 flex flex-col min-h-0">
            {/* Messages */}
            <ScrollArea className="flex-1">
              <div className="max-w-3xl mx-auto px-4 lg:px-6 py-4">
                {displayMessages.length === 0 && !isLoading ? (
                  <WelcomeMessage
                    onSuggestion={(text) => {
                      if (!sampleMode) {
                        sendMessage(text)
                      } else {
                        setInputValue(text)
                      }
                    }}
                  />
                ) : (
                  <div className="space-y-4">
                    {displayMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                      >
                        <div className="max-w-[75%]">
                          {msg.role === 'user' ? (
                            <div className="px-4 py-2.5 rounded-2xl rounded-br-md bg-primary text-primary-foreground text-sm shadow-md">
                              {msg.content}
                            </div>
                          ) : (
                            <div
                              className={`px-4 py-3 rounded-2xl rounded-bl-md bg-white/75 backdrop-blur-md border shadow-sm ${msg.error ? 'border-destructive/30' : 'border-border/50'}`}
                            >
                              {msg.error ? (
                                <div className="flex items-start gap-2">
                                  <RiCloseLine className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
                                  <div>
                                    <p className="text-sm text-destructive">{msg.content}</p>
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className="mt-2 text-xs h-7"
                                      onClick={() => {
                                        const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user')
                                        if (lastUserMsg) sendMessage(lastUserMsg.content)
                                      }}
                                    >
                                      <RiRefreshLine className="w-3 h-3 mr-1" />
                                      Retry
                                    </Button>
                                  </div>
                                </div>
                              ) : (
                                <div>
                                  {msg.agentResult ? (
                                    <>
                                      {renderMarkdown(msg.agentResult.message)}

                                      {hasMeetingDetails(msg.agentResult.meeting_details) && (
                                        <EventSummaryCard
                                          details={msg.agentResult.meeting_details}
                                          actionType={msg.agentResult.action_type}
                                          onCancel={sampleMode ? undefined : handleCancelMeeting}
                                        />
                                      )}

                                      {Array.isArray(msg.agentResult.available_slots) && msg.agentResult.available_slots.length > 0 && (
                                        <TimeSlotChips
                                          slots={msg.agentResult.available_slots}
                                          onSelect={sampleMode ? () => {} : handleSlotSelect}
                                        />
                                      )}

                                      {msg.agentResult.action_type && msg.agentResult.action_type !== 'general' && (
                                        <div className="mt-2 flex items-center gap-1.5">
                                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 capitalize bg-secondary/30">
                                            {msg.agentResult.action_type.replace(/_/g, ' ')}
                                          </Badge>
                                        </div>
                                      )}
                                    </>
                                  ) : (
                                    renderMarkdown(msg.content)
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                          <p className="text-[10px] text-muted-foreground/60 mt-1 px-1">
                            {msg.timestamp instanceof Date
                              ? msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                              : ''}
                          </p>
                        </div>
                      </div>
                    ))}

                    {isLoading && (
                      <div className="flex justify-start">
                        <div className="rounded-2xl rounded-bl-md bg-white/75 backdrop-blur-md border border-border/50 shadow-sm">
                          <TypingIndicator />
                        </div>
                      </div>
                    )}

                    <div ref={messagesEndRef} />
                  </div>
                )}
              </div>
            </ScrollArea>

            {/* Input Bar */}
            <div className="shrink-0 border-t border-border/40 bg-white/50 backdrop-blur-md px-4 lg:px-6 py-3">
              <div className="max-w-3xl mx-auto flex items-end gap-3">
                <div className="flex-1 relative">
                  <textarea
                    ref={textareaRef}
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Ask me to schedule, find, or manage meetings..."
                    rows={1}
                    disabled={sampleMode}
                    className="w-full resize-none rounded-xl border border-border/60 bg-white/80 backdrop-blur-sm px-4 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary/40 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                    style={{ maxHeight: '96px' }}
                  />
                </div>
                <Button
                  onClick={handleSubmit}
                  disabled={!inputValue.trim() || isLoading || sampleMode}
                  size="icon"
                  className="rounded-xl h-10 w-10 bg-primary hover:bg-primary/90 text-primary-foreground shadow-md shrink-0"
                >
                  <RiSendPlaneFill className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Agent Activity Panel */}
      {showActivityPanel && (
        <div className="fixed bottom-4 right-4 z-50 w-80 max-h-[500px] overflow-hidden rounded-xl shadow-lg border border-border">
          <AgentActivityPanel {...agentActivity} />
        </div>
      )}
    </div>
  )
}
