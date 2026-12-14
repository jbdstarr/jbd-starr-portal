import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  ArrowDownRight, ArrowUpRight, Bell, CalendarDays, Check, ChevronRight, Eye, EyeOff,
  CircleDollarSign, ClipboardList, Clock3, FileText, Hammer, Home, LogOut,
  Menu, MessageSquare, Plus, Send, ShieldCheck, Users, X,
} from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  formatCAD, formatDate, PROJECT_STATUS, stageLabel, supabase, torontoDate, torontoMonth,
} from './supabase'
import type { Profile, Role } from './supabase'

type Row = Record<string, unknown> & { id: string }
type NavItem = { label: string; icon: typeof Home }

const adminNav: NavItem[] = [
  { label: 'Overview', icon: Home }, { label: 'Projects', icon: Hammer },
  { label: 'Estimates', icon: FileText }, { label: 'Bids', icon: ClipboardList },
  { label: 'Time', icon: Clock3 }, { label: 'Payments', icon: CircleDollarSign },
  { label: 'Leads', icon: Users }, { label: 'Calendar', icon: CalendarDays },
  { label: 'Reviews', icon: ShieldCheck }, { label: 'Notifications', icon: Bell },
]
const clientNav: NavItem[] = [
  { label: 'My project', icon: Home }, { label: 'Daily logs', icon: ClipboardList },
  { label: 'Change orders', icon: FileText }, { label: 'Payments', icon: CircleDollarSign },
  { label: 'Documents', icon: FileText }, { label: 'Messages', icon: MessageSquare },
]
const subNav: NavItem[] = [
  { label: 'My work', icon: Home }, { label: 'My bids', icon: ClipboardList },
  { label: 'Assigned tasks', icon: Check }, { label: 'Schedule', icon: CalendarDays },
]
const ADMIN_EMAIL = 'jbdstarr@outlook.com'
const ADMIN_OTP_PENDING = 'jbd-admin-otp-pending'
const ADMIN_PASSWORD_UNVERIFIED = 'jbd-admin-password-unverified'
const PASSWORD_SIGNIN_ACTIVE = 'jbd-password-signin-active'
const LOGIN_DOOR = 'jbd-login-door'

function App() {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const location = useLocation()
  const navigate = useNavigate()

  const loadProfile = useCallback(async () => {
    if (!supabase) { setLoading(false); return }
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) { setProfile(null); setLoading(false); return }
    const { data, error: profileError } = await supabase
      .from('profiles').select('id,email,full_name,role').eq('id', session.user.id).single()
    if (profileError) {
      setError(profileError.message)
      setProfile(null)
    } else {
      const verified = data as Profile
      const selectedDoor = sessionStorage.getItem(LOGIN_DOOR) as Role | null
      if (selectedDoor && selectedDoor !== verified.role) {
        setError(`This account is registered as ${verified.role === 'subcontractor' ? 'Subcontractor' : verified.role[0].toUpperCase() + verified.role.slice(1)}. Sign out to use a different account.`)
        setProfile(null)
      } else if (verified.email.toLowerCase() === ADMIN_EMAIL && verified.role !== 'admin') {
        setError('The administrator profile has an incorrect role. Update it in Supabase before signing in.')
        setProfile(null)
      } else if (verified.role === 'admin' && sessionStorage.getItem(ADMIN_PASSWORD_UNVERIFIED) === 'true' && sessionStorage.getItem(ADMIN_OTP_PENDING) !== 'true') {
        setError('Admin sign-in requires email verification. Sign in again to receive the verification email.')
        setProfile(null)
        await supabase.auth.signOut()
      } else {
        sessionStorage.removeItem(LOGIN_DOOR)
        sessionStorage.removeItem(ADMIN_OTP_PENDING)
        sessionStorage.removeItem(ADMIN_PASSWORD_UNVERIFIED)
        setProfile(verified)
      }
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    void loadProfile()
    if (!supabase) return
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!session) {
        setProfile(null)
        setLoading(false)
      } else if (event === 'SIGNED_IN' && sessionStorage.getItem(PASSWORD_SIGNIN_ACTIVE) !== 'true') {
        window.setTimeout(() => void loadProfile(), 0)
      }
    })
    return () => subscription.unsubscribe()
  }, [loadProfile])

  useEffect(() => {
    if (!profile || location.pathname !== '/') return
    navigate(profile.role === 'admin' ? '/admin' : profile.role === 'client' ? '/client' : '/subcontractor', { replace: true })
  }, [location.pathname, navigate, profile])

  if (loading) return <div className="loading-screen"><span className="brand-mark">J</span><p>Opening your project portal…</p></div>
  if (location.pathname === '/lead') return <LeadForm />
  if (!profile) return <Login error={error} onLogin={loadProfile} onSignOut={async () => {
    sessionStorage.removeItem(LOGIN_DOOR)
    sessionStorage.removeItem(ADMIN_OTP_PENDING)
    sessionStorage.removeItem(ADMIN_PASSWORD_UNVERIFIED)
    sessionStorage.removeItem(PASSWORD_SIGNIN_ACTIVE)
    if (supabase) await supabase.auth.signOut()
  }} />
  const root = profile.role === 'admin' ? '/admin' : profile.role === 'client' ? '/client' : '/subcontractor'
  if (!location.pathname.startsWith(root)) navigate(root, { replace: true })
  return <Portal profile={profile} onSignOut={async () => {
    sessionStorage.removeItem(LOGIN_DOOR)
    sessionStorage.removeItem(ADMIN_OTP_PENDING)
    sessionStorage.removeItem(ADMIN_PASSWORD_UNVERIFIED)
    sessionStorage.removeItem(PASSWORD_SIGNIN_ACTIVE)
    if (supabase) await supabase.auth.signOut()
    setProfile(null)
    navigate('/')
  }} />
}

function Login({ error, onLogin, onSignOut }: { error: string; onLogin: () => void; onSignOut: () => void }) {
  const [mode, setMode] = useState<Role>(() => {
    const savedDoor = sessionStorage.getItem(LOGIN_DOOR)
    return savedDoor === 'admin' || savedDoor === 'client' || savedDoor === 'subcontractor' ? savedDoor : 'client'
  })
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState(error)
  const [busy, setBusy] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [otp, setOtp] = useState('')
  const [pendingAdminOtp, setPendingAdminOtp] = useState(() => sessionStorage.getItem(ADMIN_OTP_PENDING) === 'true')

  useEffect(() => setMessage(error), [error])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!supabase) { setMessage('Portal setup is incomplete. Add your Supabase URL and anon key to the deployment environment.'); return }
    setBusy(true); setMessage('')
    sessionStorage.setItem(LOGIN_DOOR, mode)
    sessionStorage.setItem(PASSWORD_SIGNIN_ACTIVE, 'true')
    const { data, error: authError } = await supabase.auth.signInWithPassword({ email, password })
    if (authError) {
      sessionStorage.removeItem(LOGIN_DOOR)
      sessionStorage.removeItem(PASSWORD_SIGNIN_ACTIVE)
      setMessage(authError.message)
    } else {
      const { data: row, error: roleError } = await supabase
        .from('profiles').select('role').eq('id', data.user.id).single()
      if (roleError) {
        sessionStorage.removeItem(LOGIN_DOOR)
        sessionStorage.removeItem(PASSWORD_SIGNIN_ACTIVE)
        await supabase.auth.signOut()
        setMessage(roleError.message)
      } else {
        if (row?.role === 'admin') sessionStorage.setItem(ADMIN_PASSWORD_UNVERIFIED, 'true')
        sessionStorage.removeItem(PASSWORD_SIGNIN_ACTIVE)
        if (row?.role !== mode) {
          const registeredRole = row?.role as Role | undefined
          if (registeredRole) {
            setMessage(`This account is registered as ${registeredRole === 'subcontractor' ? 'Subcontractor' : registeredRole[0].toUpperCase() + registeredRole.slice(1)}. Sign out to use a different account.`)
          } else {
            sessionStorage.removeItem(LOGIN_DOOR)
            await supabase.auth.signOut()
            setMessage('The account profile could not be found. Contact the portal administrator.')
          }
        } else if (mode === 'admin') {
          const { error: otpError } = await supabase.auth.signInWithOtp({
            email: ADMIN_EMAIL,
            options: {
              shouldCreateUser: false,
              emailRedirectTo: 'https://portal.jbdstarr.ca',
            },
          })
          if (otpError) {
            await supabase.auth.signOut()
            sessionStorage.removeItem(LOGIN_DOOR)
            sessionStorage.removeItem(ADMIN_PASSWORD_UNVERIFIED)
            setMessage(otpError.message)
          } else {
            sessionStorage.setItem(ADMIN_OTP_PENDING, 'true')
            sessionStorage.removeItem(ADMIN_PASSWORD_UNVERIFIED)
            await supabase.auth.signOut()
            setPendingAdminOtp(true)
            setMessage(`A verification email was sent to ${ADMIN_EMAIL}. Open its sign-in link to continue, or enter the code if the email includes one.`)
          }
        } else {
          sessionStorage.removeItem(LOGIN_DOOR)
          onLogin()
        }
      }
    }
    setBusy(false)
  }

  async function verifyAdminOtp(event: FormEvent) {
    event.preventDefault()
    if (!supabase) { setMessage('Portal setup is incomplete. Add your Supabase URL and anon key to the deployment environment.'); return }
    setBusy(true)
    setMessage('')
    const { error: otpError } = await supabase.auth.verifyOtp({
      email: ADMIN_EMAIL,
      token: otp,
      type: 'email',
    })
    if (otpError) {
      setMessage(otpError.message)
    } else {
      sessionStorage.removeItem(ADMIN_OTP_PENDING)
      sessionStorage.removeItem(ADMIN_PASSWORD_UNVERIFIED)
      sessionStorage.removeItem(LOGIN_DOOR)
      setPendingAdminOtp(false)
      onLogin()
    }
    setBusy(false)
  }

  async function resendAdminOtp() {
    if (!supabase) { setMessage('Portal setup is incomplete. Add your Supabase URL and anon key to the deployment environment.'); return }
    setBusy(true)
    setMessage('')
    const { error: otpError } = await supabase.auth.signInWithOtp({
      email: ADMIN_EMAIL,
      options: {
        shouldCreateUser: false,
        emailRedirectTo: 'https://portal.jbdstarr.ca',
      },
    })
    setMessage(otpError ? otpError.message : `A new verification email was sent to ${ADMIN_EMAIL}.`)
    setBusy(false)
  }

  async function resetPassword() {
    if (!supabase) { setMessage('Portal setup is incomplete. Add your Supabase URL and anon key to the deployment environment.'); return }
    if (!email.trim()) { setMessage('Enter your email address first, then select “Forgot password?”.'); return }
    setBusy(true)
    setMessage('')
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: 'https://portal.jbdstarr.ca',
    })
    setMessage(resetError ? resetError.message : 'If an account exists for this email, a password reset link has been sent.')
    setBusy(false)
  }

  return <main className="login-layout">
    <section className="login-story">
      <Link to="/" className="brand"><span className="brand-mark">J</span><span>JBD <b>STARR</b><small>BUILDING WITH PURPOSE</small></span></Link>
      <div className="login-copy"><p className="eyebrow">BRAMPTON · ONTARIO</p><h1>Every detail.<br /><em>Handled.</em></h1><p>Your project, progress, and people — together in one place.</p></div>
      <p className="story-foot">RENOVATION · CRAFT · COMMITMENT</p>
    </section>
    <section className="login-panel">
      <form className="auth-card" onSubmit={pendingAdminOtp ? verifyAdminOtp : submit}>
        <p className="eyebrow">WELCOME BACK</p><h2>Sign in to your portal</h2>
        {!pendingAdminOtp ? <>
          <div className="role-picker" aria-label="Choose account type">
            {(['admin', 'client', 'subcontractor'] as Role[]).map(role =>
              <button type="button" className={mode === role ? 'role-option selected' : 'role-option'} key={role} onClick={() => { setMode(role); setMessage('') }}>
                {role === 'subcontractor' ? 'Subcontractor' : role[0].toUpperCase() + role.slice(1)}
              </button>)}
          </div>
          <label>Email address<input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" /></label>
          <label>Password<div className="password-field"><input type={showPassword ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} placeholder="Your password" /><button type="button" className="password-toggle" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(value => !value)}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></label>
          <button type="button" className="text-button forgot-password" disabled={busy} onClick={() => void resetPassword()}>Forgot password?</button>
        </> : <>
          <p className="muted">Open the sign-in link sent to <strong>{ADMIN_EMAIL}</strong> to continue. If your email includes a one-time code, enter it below instead.</p>
          <label>One-time code<input type="text" inputMode="numeric" autoComplete="one-time-code" value={otp} onChange={e => setOtp(e.target.value)} placeholder="Enter code if provided" /></label>
          <button type="button" className="text-button forgot-password" disabled={busy} onClick={() => void resendAdminOtp()}>Resend verification email</button>
        </>}
        {message && <p className={message.startsWith('A verification email') || message.startsWith('A new verification email') || message.startsWith('If an account exists') ? 'form-success' : 'form-error'} role={message.startsWith('A verification email') || message.startsWith('A new verification email') || message.startsWith('If an account exists') ? 'status' : 'alert'}>{message}</p>}
        {message.startsWith('This account is registered as ') && <button className="button button-light full-width" type="button" onClick={() => { void onSignOut(); setMessage('You have been signed out.') }}><LogOut size={15} />Sign out</button>}
        <button className="button button-dark full-width" type="submit" disabled={busy}>{busy ? pendingAdminOtp ? 'Verifying…' : 'Signing in…' : pendingAdminOtp ? 'Verify code' : 'Sign in'}<ChevronRight size={17} /></button>
        {pendingAdminOtp && <button type="button" className="text-button" onClick={() => { void onSignOut(); setPendingAdminOtp(false); setOtp(''); setMessage('') }}>Back to sign in</button>}
        <p className="auth-foot">Need a project consultation? <Link to="/lead">Tell us about it <ArrowUpRight size={13} /></Link></p>
      </form>
      <span className="login-copyright">© {new Date().getFullYear()} JBD Starr · Brampton, Ontario</span>
    </section>
  </main>
}

function Portal({ profile, onSignOut }: { profile: Profile; onSignOut: () => void }) {
  const role = profile.role
  const nav = role === 'admin' ? adminNav : role === 'client' ? clientNav : subNav
  const defaultPage = nav[0].label
  const [page, setPage] = useState(defaultPage)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [notifications, setNotifications] = useState<Row[]>([])
  const [notificationError, setNotificationError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const location = useLocation()
  const navigate = useNavigate()
  const refreshData = () => setRefresh(n => n + 1)

  useEffect(() => {
    if (!supabase || role !== 'admin' || page !== 'Notifications' || !notifications.some(row => row.read === false)) return
    void supabase.from('notifications').update({ read: true }).eq('read', false)
      .then(({ error: updateError }) => {
        if (updateError) setNotificationError(updateError.message)
        else setNotifications(rows => rows.map(row => ({ ...row, read: true })))
      })
  }, [notifications, page, role])

  useEffect(() => {
    const routePage = location.pathname.split('/')[2]
    if (routePage) {
      const matching = nav.find(item => item.label.toLowerCase().replaceAll(' ', '-') === routePage)
      if (matching) setPage(matching.label)
    } else setPage(defaultPage)
  }, [defaultPage, location.pathname, nav])

  useEffect(() => {
    if (!supabase || role !== 'admin') return
    void supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(20)
      .then(({ data }) => setNotifications((data ?? []) as Row[]))
  }, [refresh, role])

  function navigatePage(label: string) {
    setPage(label)
    setMobileOpen(false)
    navigate(`/${role}/${label.toLowerCase().replaceAll(' ', '-')}`)
  }

  return <div className="app-shell">
    <aside className={`sidebar ${mobileOpen ? 'mobile-open' : ''}`}>
      <Link to={`/${role}`} className="brand sidebar-brand"><span className="brand-mark">J</span><span>JBD <b>STARR</b><small>PROJECT PORTAL</small></span></Link>
      <p className="nav-caption">{role === 'admin' ? 'WORKSPACE' : role === 'client' ? 'YOUR PROJECT' : 'YOUR WORK'}</p>
      <nav>{nav.map(item => <button key={item.label} className={`nav-link ${page === item.label ? 'active' : ''}`} onClick={() => navigatePage(item.label)}>
        <item.icon size={18} strokeWidth={1.7} />{item.label}
        {item.label === 'Bids' && notifications.some(n => n.type === 'bid_submitted' && n.read === false) && <span className="nav-badge">!</span>}
      </button>)}</nav>
      <div className="sidebar-bottom">
        {role === 'admin' && <button className="nav-link" onClick={() => navigatePage('Notifications')}><Bell size={18} />Notifications{notifications.filter(row => row.read === false).length > 0 && <span className="count-badge">{notifications.filter(row => row.read === false).length}</span>}</button>}
        <div className="profile-chip"><span className="avatar">{profile.full_name?.slice(0, 1).toUpperCase() || profile.email.slice(0, 1).toUpperCase()}</span><div><strong>{profile.full_name || profile.email}</strong><small>{role === 'subcontractor' ? 'Subcontractor' : role[0].toUpperCase() + role.slice(1)}</small></div></div>
        <button className="nav-link signout-link" type="button" onClick={onSignOut}><LogOut size={18} />Sign out</button>
      </div>
    </aside>
    {mobileOpen && <button aria-label="Close navigation" className="scrim" onClick={() => setMobileOpen(false)} />}
    <main className="main-panel">
      <header className="topbar">
        <button className="icon-button mobile-menu" aria-label="Open menu" onClick={() => setMobileOpen(true)}><Menu size={21} /></button>
        <div><p className="breadcrumb">JBD STARR <span>/</span> {page.toUpperCase()}</p><h1>{page}</h1></div>
        <div className="topbar-right">{role === 'admin' && <button className="icon-button notification-button" aria-label={`${notifications.filter(row => row.read === false).length} unread notifications`} onClick={() => navigatePage('Notifications')}><Bell size={19} />{notifications.some(row => row.read === false) && <i />}</button>}<span className="topbar-date">{new Intl.DateTimeFormat('en-CA', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'America/Toronto' }).format(new Date())}</span><button className="button button-light topbar-signout" type="button" onClick={onSignOut}><LogOut size={15} />Sign out</button></div>
      </header>
      <div className="content-area">
        {role === 'admin' && page === 'Notifications' && notificationError && <ErrorBanner message={notificationError} />}
        {role === 'admin' ? <AdminPage page={page} profile={profile} refresh={refresh} refreshData={refreshData} notifications={notifications} />
          : role === 'client' ? <ClientPage page={page} profile={profile} refresh={refresh} refreshData={refreshData} />
            : <SubPage page={page} profile={profile} refresh={refresh} refreshData={refreshData} />}
      </div>
    </main>
  </div>
}

function useRows(table: string, select = '*', refresh = 0, filters: [string, string, unknown][] = []) {
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!supabase) { setRows([]); setLoading(false); return }
    let active = true
    setLoading(true)
    let query = supabase.from(table).select(select)
    for (const [method, column, value] of filters) {
      if (method === 'order') query = query.order(column, { ascending: Boolean(value) })
      else if (method === 'eq') query = query.eq(column, value as string)
    }
    void query.then(({ data, error: requestError }) => {
      if (!active) return
      setRows((data ?? []) as unknown as Row[])
      setError(requestError?.message ?? '')
      setLoading(false)
    })
    return () => { active = false }
  }, [JSON.stringify(filters), refresh, select, table])
  return { rows, loading, error }
}

function AdminPage({ page, profile, refresh, refreshData, notifications }: { page: string; profile: Profile; refresh: number; refreshData: () => void; notifications: Row[] }) {
  const { rows: projects } = useRows('projects', '*,project_financials(budget,outstanding)', refresh, [['order', 'created_at', false]])
  const { rows: leads } = useRows('leads', '*', refresh)
  const { rows: bids } = useRows('bids', '*', refresh)
  const { rows: orders } = useRows('change_orders', '*', refresh, [['eq', 'status', 'pending']])
  const { rows: payments } = useRows('payments', '*', refresh)
  const [selectedProject, setSelectedProject] = useState<Row | null>(null)
  const [showForm, setShowForm] = useState(false)
  useEffect(() => {
    if (!selectedProject) return
    const updated = projects.find(project => project.id === selectedProject.id)
    if (updated && updated !== selectedProject) setSelectedProject(updated)
  }, [projects, selectedProject])
  const overdue = payments.filter(row => row.status !== 'paid' && String(row.due_date ?? '') < torontoDate())
  const collected = payments.filter(row => row.status === 'paid').reduce((n, row) => n + Number(row.amount ?? 0), 0)

  if (selectedProject) return <ProjectDetail project={selectedProject} profile={profile} onBack={() => setSelectedProject(null)} refresh={refresh} refreshData={refreshData} />
  if (page === 'Overview') return <div className="page-stack">
    <div className="welcome-row"><div><p className="muted">YOUR BUSINESS AT A GLANCE</p><h2>Good work starts with a clear view.</h2><p>Here’s what’s happening across your projects today.</p></div><button className="button button-gold" onClick={() => setShowForm(true)}><Plus size={17} /> New project</button></div>
    <div className="stats-grid">
      <StatCard title="New leads" value={leads.filter(row => row.status === 'new').length} icon={Users} detail="Ready for a first call" />
      <StatCard title="Active projects" value={projects.filter(row => row.status !== 'completed').length} icon={Hammer} detail={`${projects.length} total projects`} />
      <StatCard title="Bids received" value={bids.filter(row => row.amount).length} icon={ClipboardList} detail="Across active requests" />
      <StatCard title="Change orders" value={orders.length} icon={FileText} detail="Awaiting client decision" />
      <StatCard title="Overdue payments" value={overdue.length} icon={Clock3} detail="Requires follow-up" />
      <StatCard title="Collected" value={formatCAD(collected)} icon={CircleDollarSign} detail="Payments marked received" />
    </div>
    <section className="panel"><div className="panel-heading"><div><p className="eyebrow">CURRENT WORK</p><h3>Projects</h3></div><button className="text-button" onClick={() => setShowForm(true)}>Add project <Plus size={15} /></button></div><ProjectsTable projects={projects.slice(0, 5)} onSelect={setSelectedProject} /></section>
    {notifications.length > 0 && <section className="panel"><div className="panel-heading"><div><p className="eyebrow">ACTIVITY</p><h3>Recent notifications</h3></div></div><NotificationList rows={notifications.slice(0, 4)} /></section>}
    {showForm && <ProjectForm profile={profile} onClose={() => setShowForm(false)} refreshData={refreshData} />}
  </div>
  if (page === 'Projects') return <div className="page-stack"><div className="page-actions"><p className="muted">Manage project status, records, budget, and job costs.</p><button className="button button-gold" onClick={() => setShowForm(true)}><Plus size={17} /> New project</button></div><section className="panel"><ProjectsTable projects={projects} onSelect={setSelectedProject} /></section>{showForm && <ProjectForm profile={profile} onClose={() => setShowForm(false)} refreshData={refreshData} />}</div>
  if (page === 'Leads') return <AdminListPage title="Leads" subtitle="Public consultation requests and their follow-up status." table="leads" refresh={refresh} refreshData={refreshData} columns={['name', 'email', 'phone', 'project_type', 'status', 'created_at']} />
  if (page === 'Estimates') return <AdminListPage title="Estimates" subtitle="Estimates created for renovation projects." table="estimates" refresh={refresh} refreshData={refreshData} columns={['title', 'amount', 'status', 'valid_until', 'created_at']} />
  if (page === 'Bids') return <AdminListPage title="Bids" subtitle="Subcontractor proposals. Only administrators can view all bids." table="bids" refresh={refresh} refreshData={refreshData} columns={['trade', 'amount', 'status', 'submitted_at']} />
  if (page === 'Time') return <AdminListPage title="Time entries" subtitle="Clock-in and clock-out records submitted by subcontractors." table="time_entries" refresh={refresh} refreshData={refreshData} columns={['project_id', 'clock_in', 'clock_out', 'hours', 'notes']} />
  if (page === 'Payments') return <AdminListPage title="Payments" subtitle="Project payment schedule and receipts." table="payments" refresh={refresh} refreshData={refreshData} columns={['description', 'amount', 'due_date', 'status', 'paid_at']} />
  if (page === 'Calendar') return <CalendarPage refresh={refresh} />
  if (page === 'Reviews') return <AdminListPage title="Reviews" subtitle="Only reviews entered by an administrator are shown. No testimonials are fabricated." table="reviews" refresh={refresh} refreshData={refreshData} columns={['client_name', 'rating', 'body', 'published', 'created_at']} />
  return <div className="page-stack"><section className="panel"><div className="panel-heading"><div><p className="eyebrow">INBOX</p><h3>Notifications</h3></div></div><NotificationList rows={notifications} /></section></div>
}

function StatCard({ title, value, icon: Icon, detail }: { title: string; value: string | number; icon: typeof Home; detail: string }) {
  return <article className="stat-card"><div className="stat-top"><span>{title}</span><Icon size={18} /></div><strong>{value}</strong><small>{detail}</small></article>
}

function ProjectsTable({ projects, onSelect }: { projects: Row[]; onSelect: (row: Row) => void }) {
  if (!projects.length) return <EmptyState title="No projects yet" body="Create a project to start organizing the work." />
  return <div className="table-scroll"><table><thead><tr><th>PROJECT</th><th>CLIENT</th><th>STAGE</th><th>START DATE</th><th></th></tr></thead><tbody>
    {projects.map(project => <tr key={project.id} onClick={() => onSelect(project)} className="clickable-row"><td><strong>{String(project.name ?? 'Untitled')}</strong><small className="table-sub">{String(project.address ?? '—')}</small></td><td>{String(project.client_name ?? '—')}</td><td><span className="status-pill">{stageLabel(String(project.status ?? 'lead_received'))}</span></td><td>{formatDate(String(project.start_date ?? ''))}</td><td><ChevronRight size={17} /></td></tr>)}
  </tbody></table></div>
}

function ProjectDetail({ project, profile, onBack, refresh, refreshData }: { project: Row; profile: Profile; onBack: () => void; refresh: number; refreshData: () => void }) {
  const id = String(project.id)
  const { rows: costs } = useRows('cost_entries', '*', refresh, [['eq', 'project_id', id]])
  const { rows: orders } = useRows('change_orders', '*', refresh, [['eq', 'project_id', id]])
  const { rows: tasks } = useRows('tasks', '*', refresh, [['eq', 'project_id', id]])
  const { rows: updates } = useRows('project_updates', '*', refresh, [['eq', 'project_id', id]])
  const { rows: milestones } = useRows('milestones', '*', refresh, [['eq', 'project_id', id]])
  const { rows: projectTimes } = useRows('time_entries', '*', refresh, [['eq', 'project_id', id]])
  const { rows: documents } = useRows('documents', '*', refresh, [['eq', 'project_id', id]])
  const financialJoin = project.project_financials as Row | Row[] | null
  const financial = Array.isArray(financialJoin) ? financialJoin[0] : financialJoin
  const budget = Number(financial?.budget ?? 0)
  const approvedChanges = orders.filter(row => row.status === 'approved').reduce((n, row) => n + Number(row.amount ?? 0), 0)
  const spent = costs.reduce((n, row) => n + Number(row.amount ?? 0), 0)
  const adjustedBudget = budget + approvedChanges
  const categories = ['materials', 'labor', 'subcontractor', 'equipment', 'other']
  const [showForm, setShowForm] = useState('')
  const [editing, setEditing] = useState(false)
  async function updateProject(field: string, value: string) {
    if (!supabase) return
    const { error } = await supabase.from('projects').update({ [field]: value }).eq('id', id)
    if (error) alert(error.message)
    else refreshData()
  }
  return <div className="page-stack">
    <button className="back-button" onClick={onBack}>← All projects</button>
    <div className="detail-title"><div><p className="eyebrow">PROJECT OVERVIEW</p><h2>{String(project.name)}</h2><p>{String(project.address ?? '')}</p></div><button className="button button-light" onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Edit details'}</button></div>
    {editing && <div className="panel inline-edit"><label>Project stage<select value={String(project.status)} onChange={e => void updateProject('status', e.target.value)}>{PROJECT_STATUS.map(s => <option value={s} key={s}>{stageLabel(s)}</option>)}</select></label><label>Start date<input type="date" defaultValue={String(project.start_date ?? '')} onBlur={e => void updateProject('start_date', e.target.value)} /></label><label>Client name<input defaultValue={String(project.client_name ?? '')} onBlur={e => void updateProject('client_name', e.target.value)} /></label></div>}
    <div className="stats-grid detail-stats"><StatCard title="Contract budget" value={formatCAD(adjustedBudget)} icon={CircleDollarSign} detail={`${formatCAD(budget)} original + approved changes`} /><StatCard title="Actual cost" value={formatCAD(spent)} icon={ArrowDownRight} detail="Recorded job costs" /><StatCard title="Variance" value={formatCAD(adjustedBudget - spent)} icon={ArrowUpRight} detail={spent > adjustedBudget ? 'Over budget' : 'Remaining budget'} /><StatCard title="Outstanding" value={formatCAD(Number(financial?.outstanding ?? 0))} icon={Clock3} detail="Unpaid project balance" /></div>
    {spent > adjustedBudget && <div className="warning-banner"><Bell size={18} /> Project is over budget by {formatCAD(spent - adjustedBudget)}.</div>}
    <div className="two-column"><section className="panel"><div className="panel-heading"><div><p className="eyebrow">COST BREAKDOWN</p><h3>Job costing</h3></div><button className="text-button" onClick={() => setShowForm('cost_entries')}><Plus size={15} /> Add cost</button></div>{categories.map(category => <div className="cost-row" key={category}><span>{category[0].toUpperCase() + category.slice(1)}</span><strong>{formatCAD(costs.filter(row => row.category === category).reduce((n, row) => n + Number(row.amount ?? 0), 0))}</strong></div>)}</section><section className="panel"><div className="panel-heading"><div><p className="eyebrow">LABOUR</p><h3>Time recorded</h3></div></div><p className="big-number">{projectTimes.reduce((n, row) => n + Number(row.hours ?? 0), 0).toFixed(1)} hrs</p><p className="muted">Total subcontractor time recorded.</p></section></div>
    <div className="three-column">
      <RecordPanel title="Tasks & punch list" rows={tasks} fields={['title', 'type', 'status', 'due_date']} onAdd={() => setShowForm('tasks')} />
      <RecordPanel title="Milestones" rows={milestones} fields={['title', 'due_date', 'status']} onAdd={() => setShowForm('milestones')} />
      <RecordPanel title="Daily logs" rows={updates} fields={['title', 'body', 'created_at']} onAdd={() => setShowForm('daily_log')} />
    </div>
    <RecordPanel title="Change orders" rows={orders} fields={['title', 'amount', 'status', 'created_at']} onAdd={() => setShowForm('change_orders')} />
    <div className="two-column"><section className="panel"><div className="panel-heading"><div><p className="eyebrow">PROJECT FILES</p><h3>Documents</h3></div></div><ProjectDocuments rows={documents} projectId={id} profile={profile} refreshData={refreshData} /></section><AdminMessages projectId={id} profile={profile} refresh={refresh} refreshData={refreshData} /></div>
    {showForm === 'daily_log' ? <DailyLogForm projectId={id} profile={profile} onClose={() => setShowForm('')} refreshData={refreshData} /> : showForm && <RecordForm table={showForm} projectId={id} onClose={() => setShowForm('')} refreshData={refreshData} />}
  </div>
}

function RecordPanel({ title, rows, fields, onAdd }: { title: string; rows: Row[]; fields: string[]; onAdd: () => void }) {
  return <section className="panel"><div className="panel-heading"><h3>{title}</h3><button className="icon-button" onClick={onAdd} aria-label={`Add ${title}`}><Plus size={17} /></button></div>{rows.length === 0 ? <p className="muted small-pad">Nothing recorded yet.</p> : rows.map(row => <div key={row.id} className="record-row"><strong>{String(row[fields[0]] ?? 'Entry')}</strong><small>{fields.slice(1).map(field => row[field] ? `${field === 'due_date' || field === 'created_at' ? formatDate(String(row[field])) : String(row[field])}` : '').filter(Boolean).join(' · ')}</small></div>)}</section>
}

function ClientPage({ page, profile, refresh, refreshData }: { page: string; profile: Profile; refresh: number; refreshData: () => void }) {
  const { rows: projects } = useRows('projects', '*,project_financials(budget,outstanding)', refresh, [['order', 'created_at', false]])
  const [selectedProjectId, setSelectedProjectId] = useState('')
  const project = projects.find(row => row.id === selectedProjectId) ?? projects[0]
  const id = String(project?.id ?? '')
  const { rows: updates } = useRows('project_updates', '*', refresh, [['eq', 'project_id', id]])
  const { rows: orders } = useRows('change_orders', '*', refresh, [['eq', 'project_id', id]])
  const { rows: payments } = useRows('payments', '*', refresh, [['eq', 'project_id', id]])
  const { rows: documents } = useRows('documents', '*', refresh, [['eq', 'project_id', id]])
  const { rows: messages } = useRows('messages', '*', refresh, [['eq', 'project_id', id], ['order', 'created_at', false]])
  const [draft, setDraft] = useState('')
  if (!project) return <EmptyState title="No project linked to your account" body="Your project administrator will connect your portal when your project is set up." />
  const stageIndex = PROJECT_STATUS.indexOf(String(project.status) as (typeof PROJECT_STATUS)[number])
  const financialJoin = project.project_financials as Row | Row[] | null
  const financial = Array.isArray(financialJoin) ? financialJoin[0] : financialJoin
  const budget = Number(financial?.budget ?? 0)
  const unpaid = payments.filter(row => row.status !== 'paid').reduce((n, row) => n + Number(row.amount ?? 0), 0)
  async function decide(id: string, status: 'approved' | 'declined') {
    if (!supabase) return
    const { error } = await supabase.from('change_orders').update({ status, decided_at: new Date().toISOString() }).eq('id', id)
    if (error) alert(error.message)
    else refreshData()
  }
  async function sendMessage(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !draft.trim()) return
    const { error } = await supabase.from('messages').insert({ project_id: id, sender_id: profile.id, body: draft.trim() })
    if (error) alert(error.message)
    else { setDraft(''); refreshData() }
  }
  return <div className="page-stack">
    {page === 'My project' && <>
      <div className="client-hero"><p className="eyebrow">YOUR RENOVATION</p>{projects.length > 1 && <label className="client-project-picker">Choose a project<select value={project.id} onChange={event => setSelectedProjectId(event.target.value)}>{projects.map(row => <option value={row.id} key={row.id}>{String(row.name)}</option>)}</select></label>}<h2>{String(project.name)}</h2><p>{String(project.address ?? '')}</p><div className="progress-heading"><span>{stageLabel(String(project.status))}</span><strong>{Math.max(0, stageIndex + 1)} of 9 stages</strong></div><div className="progress-track"><span style={{ width: `${Math.max(0, ((stageIndex + 1) / 9) * 100)}%` }} /></div></div>
      <div className="stage-list">{PROJECT_STATUS.map((status, index) => <div key={status} className={`stage-item ${index < stageIndex ? 'complete' : ''} ${index === stageIndex ? 'current' : ''}`}><span className="stage-dot">{index < stageIndex ? <Check size={12} /> : index + 1}</span><span>{stageLabel(status)}</span></div>)}</div>
      <div className="stats-grid client-stats"><StatCard title="Project budget" value={formatCAD(budget)} icon={CircleDollarSign} detail="Your approved project amount" /><StatCard title="Payments remaining" value={formatCAD(unpaid)} icon={Clock3} detail="Scheduled, not yet paid" /></div>
      <section className="panel"><div className="panel-heading"><div><p className="eyebrow">LATEST ACTIVITY</p><h3>Daily logs</h3></div></div><LogList rows={updates.slice(0, 4)} /></section>
    </>}
    {page === 'Daily logs' && <section className="panel"><div className="panel-heading"><div><p className="eyebrow">PROJECT JOURNAL</p><h3>Daily logs</h3></div></div><LogList rows={updates} /></section>}
    {page === 'Change orders' && <section className="panel"><div className="panel-heading"><div><p className="eyebrow">SCOPE UPDATES</p><h3>Change orders</h3></div></div>{orders.length ? orders.map(row => <div className="change-row" key={row.id}><div><strong>{String(row.title)}</strong><p>{String(row.description ?? '')}</p><small>{formatCAD(Number(row.amount))} · {formatDate(String(row.created_at ?? ''))}</small></div><div>{row.status === 'pending' ? <div className="decision-buttons"><button className="button button-light" onClick={() => void decide(row.id, 'declined')}>Decline</button><button className="button button-gold" onClick={() => void decide(row.id, 'approved')}>Approve</button></div> : <span className="status-pill">{String(row.status)}</span>}</div></div>) : <EmptyState title="No change orders" body="There are no scope changes awaiting your review." />}</section>}
    {page === 'Payments' && <RecordsTable title="Payment schedule" rows={payments} fields={['description', 'amount', 'due_date', 'status', 'paid_at']} moneyFields={['amount']} />}
    {page === 'Documents' && <DocumentsList rows={documents} />}
    {page === 'Messages' && <section className="panel"><div className="panel-heading"><div><p className="eyebrow">PROJECT CONVERSATION</p><h3>Messages</h3></div></div><MessageList rows={messages} profile={profile} /><form className="message-form" onSubmit={sendMessage}><input aria-label="Write a message" value={draft} onChange={e => setDraft(e.target.value)} placeholder="Write a message…" required /><button className="button button-dark" aria-label="Send message"><Send size={17} /></button></form></section>}
  </div>
}

function SubPage({ page, profile, refresh, refreshData }: { page: string; profile: Profile; refresh: number; refreshData: () => void }) {
  const { rows: bids } = useRows('bids', '*', refresh, [['eq', 'subcontractor_email', profile.email]])
  const { rows: tasks } = useRows('tasks', '*', refresh, [['eq', 'assigned_to_email', profile.email]])
  const { rows: timeEntries } = useRows('time_entries', '*', refresh, [['eq', 'user_id', profile.id], ['order', 'clock_in', false]])
  const { rows: projects } = useRows('projects', '*', refresh)
  const [bidValue, setBidValue] = useState<Record<string, string>>({})
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [clockError, setClockError] = useState('')
  const openEntry = timeEntries.find(row => !row.clock_out)
  const ownsOpenEntry = openEntry?.user_id === profile.id
  async function clock() {
    if (!supabase) return
    if (openEntry && !ownsOpenEntry) {
      setClockError('This open time entry belongs to another account. Clock out is disabled.')
      return
    }
    setBusy(true); setClockError('')
    if (openEntry) {
      const { data, error } = await supabase.from('time_entries')
        .update({ clock_out: new Date().toISOString(), notes: notes[openEntry.id] ?? null })
        .eq('id', openEntry.id).eq('user_id', profile.id).is('clock_out', null)
        .select('id').maybeSingle()
      if (error) setClockError(error.message)
      else if (!data) setClockError('Your open time entry could not be found. Refresh and try again.')
      else refreshData()
    } else {
      const { error } = await supabase.from('time_entries')
        .insert({ user_id: profile.id, project_id: projects[0]?.id ?? null })
      if (error) setClockError(error.message)
      else refreshData()
    }
    setBusy(false)
  }
  async function saveBid(id: string) {
    if (!supabase || !bidValue[id]) return
    const { error } = await supabase.from('bids').update({ amount: Number(bidValue[id]), submitted_at: new Date().toISOString(), status: 'submitted' }).eq('id', id)
    if (error) alert(error.message)
    else refreshData()
  }
  async function completeTask(id: string) {
    if (!supabase) return
    const { error } = await supabase.from('tasks').update({ status: 'done', completed_at: new Date().toISOString() }).eq('id', id)
    if (error) alert(error.message)
    else refreshData()
  }
  return <div className="page-stack">
    {page === 'My work' && <><section className="clock-card"><p className="eyebrow">TIME CLOCK</p><h2>{openEntry ? ownsOpenEntry ? 'You’re currently clocked in.' : 'An open time entry needs attention.' : 'Ready when you are.'}</h2><p>{openEntry ? `Started ${new Intl.DateTimeFormat('en-CA', { timeStyle: 'short', timeZone: 'America/Toronto' }).format(new Date(String(openEntry.clock_in)))}` : 'Clock in when you begin work on a project.'}</p>{ownsOpenEntry && openEntry && <input className="clock-note" placeholder="Add a note (optional)" value={notes[openEntry.id] ?? ''} onChange={e => setNotes({ ...notes, [openEntry.id]: e.target.value })} />}{(!openEntry || ownsOpenEntry) && <button className={`button ${openEntry ? 'button-light' : 'button-gold'}`} onClick={() => void clock()} disabled={busy}>{busy ? 'Saving…' : openEntry ? 'Clock out' : 'Clock in'}<Clock3 size={17} /></button>}{openEntry && !ownsOpenEntry && <p className="form-error">This open time entry belongs to another account. Clock out is disabled.</p>}{clockError && <p className="form-error">{clockError}</p>}</section><section className="panel"><div className="panel-heading"><div><p className="eyebrow">OPEN OPPORTUNITIES</p><h3>Your bids</h3></div></div><BidList bids={bids} bidValue={bidValue} setBidValue={setBidValue} saveBid={saveBid} /></section><section className="panel"><div className="panel-heading"><div><p className="eyebrow">UP NEXT</p><h3>Assigned tasks</h3></div></div><TaskList tasks={tasks} completeTask={completeTask} /></section></>}
    {page === 'My bids' && <section className="panel"><div className="panel-heading"><div><p className="eyebrow">BID REQUESTS</p><h3>Your bids</h3></div></div><BidList bids={bids} bidValue={bidValue} setBidValue={setBidValue} saveBid={saveBid} /></section>}
    {page === 'Assigned tasks' && <section className="panel"><div className="panel-heading"><div><p className="eyebrow">YOUR ASSIGNMENTS</p><h3>Tasks & punch list</h3></div></div><TaskList tasks={tasks} completeTask={completeTask} /></section>}
    {page === 'Schedule' && <CalendarPage refresh={refresh} />}
  </div>
}

function BidList({ bids, bidValue, setBidValue, saveBid }: { bids: Row[]; bidValue: Record<string, string>; setBidValue: (value: Record<string, string>) => void; saveBid: (id: string) => void }) {
  if (!bids.length) return <EmptyState title="No bid requests" body="Bid requests assigned to your email will appear here." />
  return <div className="record-list">{bids.map(row => <div className="bid-row" key={row.id}><div><strong>{String(row.trade ?? 'Trade bid')}</strong><p>{String(row.description ?? 'Project bid request')}</p><small className="status-pill">{String(row.status ?? 'requested')}</small></div><div className="bid-entry"><label>Bid amount (CAD)<input type="number" min="0" step="0.01" value={bidValue[row.id] ?? String(row.amount ?? '')} onChange={e => setBidValue({ ...bidValue, [row.id]: e.target.value })} /></label><button className="button button-gold" onClick={() => saveBid(row.id)}>Submit bid</button></div></div>)}</div>
}

function TaskList({ tasks, completeTask }: { tasks: Row[]; completeTask: (id: string) => void }) {
  if (!tasks.length) return <EmptyState title="No tasks assigned" body="Tasks assigned to your email will appear here." />
  return <div className="record-list">{tasks.map(task => <div className="task-row" key={task.id}><div><span className={`task-check ${task.status === 'done' ? 'checked' : ''}`}>{task.status === 'done' && <Check size={13} />}</span><div><strong>{String(task.title)}</strong><small>{String(task.type ?? 'task')} · Due {formatDate(String(task.due_date ?? ''))}</small></div></div>{task.status !== 'done' && <button className="button button-light" onClick={() => completeTask(task.id)}>Mark done</button>}</div>)}</div>
}

function CalendarPage({ refresh }: { refresh: number }) {
  const { rows: milestones } = useRows('milestones', '*', refresh, [['order', 'due_date', true]])
  const { rows: tasks } = useRows('tasks', '*', refresh, [['order', 'due_date', true]])
  const [month, setMonth] = useState(torontoMonth)
  const calendar = useMemo(() => {
    const year = month.getFullYear(), m = month.getMonth()
    const first = new Date(year, m, 1)
    const count = new Date(year, m + 1, 0).getDate()
    const offset = (first.getDay() + 6) % 7
    return [...Array(offset).fill(null), ...Array.from({ length: count }, (_, i) => i + 1)]
  }, [month])
  const events: (Row & { eventType: string })[] = [...milestones.map(row => ({ ...row, eventType: 'milestone' })), ...tasks.map(row => ({ ...row, eventType: 'task' }))]
  function eventsFor(day: number) {
    return events.filter(event => {
      const date = String(event.due_date ?? '').slice(0, 10)
      return date === `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    })
  }
  return <section className="panel calendar-panel"><div className="panel-heading"><div><p className="eyebrow">PROJECT SCHEDULE</p><h3>Milestones & due dates</h3></div><div className="month-controls"><button className="icon-button" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>‹</button><strong>{new Intl.DateTimeFormat('en-CA', { month: 'long', year: 'numeric', timeZone: 'America/Toronto' }).format(month)}</strong><button className="icon-button" aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>›</button></div></div><div className="calendar-grid">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => <span className="calendar-weekday" key={day}>{day}</span>)}{calendar.map((day, index) => <div key={`${day ?? 'blank'}-${index}`} className={`calendar-cell ${day ? '' : 'empty'}`}>{day && <><span>{day}</span>{eventsFor(day).map(event => <i className={`calendar-event ${event.eventType}`} key={event.id} title={String(event.title)}>{String(event.title)}</i>)}</>}</div>)}</div><div className="calendar-legend"><span><i className="legend-milestone" /> Milestones</span><span><i className="legend-task" /> Task due dates</span></div></section>
}

function AdminListPage({ title, subtitle, table, refresh, refreshData, columns }: { title: string; subtitle: string; table: string; refresh: number; refreshData: () => void; columns: string[] }) {
  const { rows, loading, error } = useRows(table, '*', refresh, [['order', 'created_at', false]])
  const [form, setForm] = useState(false)
  return <div className="page-stack"><div className="page-actions"><p className="muted">{subtitle}</p>{['leads', 'estimates', 'payments', 'bids'].includes(table) && <button className="button button-gold" onClick={() => setForm(true)}><Plus size={16} /> Add {title.slice(0, -1).toLowerCase()}</button>}</div>{error && <ErrorBanner message={error} />}<RecordsTable title={title} rows={rows} fields={columns} moneyFields={['amount']} loading={loading} />{form && <RecordForm table={table} onClose={() => setForm(false)} refreshData={refreshData} />}</div>
}

function RecordsTable({ title, rows, fields, moneyFields = [], loading = false }: { title: string; rows: Row[]; fields: string[]; moneyFields?: string[]; loading?: boolean }) {
  if (loading) return <div className="panel loading-copy">Loading {title.toLowerCase()}…</div>
  return <section className="panel"><div className="panel-heading"><h3>{title}</h3><span className="muted">{rows.length} records</span></div>{!rows.length ? <EmptyState title={`No ${title.toLowerCase()} yet`} body="Records will appear here once they are added." /> : <div className="table-scroll"><table><thead><tr>{fields.map(field => <th key={field}>{field.replaceAll('_', ' ').toUpperCase()}</th>)}</tr></thead><tbody>{rows.map(row => <tr key={row.id}>{fields.map(field => <td key={field}>{moneyFields.includes(field) ? formatCAD(Number(row[field])) : field.includes('date') || field.endsWith('_at') ? formatDate(String(row[field] ?? '')) : String(row[field] ?? '—')}</td>)}</tr>)}</tbody></table></div>}</section>
}

function LogList({ rows }: { rows: Row[] }) {
  if (!rows.length) return <EmptyState title="No daily logs yet" body="Project updates will be shared here as work progresses." />
  return <div className="record-list">{rows.map(row => <article className="log-card" key={row.id}><time>{formatDate(String(row.created_at ?? ''))}</time><div><h4>{String(row.title ?? 'Project update')}</h4><p>{String(row.body ?? '')}</p>{Array.isArray(row.photo_paths) && <SignedPhotoGallery paths={row.photo_paths as string[]} />}</div></article>)}</div>
}

function DocumentsList({ rows }: { rows: Row[] }) {
  if (!rows.length) return <section className="panel"><EmptyState title="No documents shared" body="Documents shared for your project will appear here." /></section>
  return <section className="panel"><div className="panel-heading"><div><p className="eyebrow">PROJECT FILES</p><h3>Documents</h3></div></div>{rows.map(row => <div className="document-row" key={row.id}><FileText size={18} /><div><strong>{String(row.name)}</strong><small>{String(row.category ?? 'Project document')} · {formatDate(String(row.created_at ?? ''))}</small></div>{Boolean(row.file_path) && <DownloadLink path={String(row.file_path)} />}</div>)}</section>
}

function MessageList({ rows, profile }: { rows: Row[]; profile: Profile }) {
  if (!rows.length) return <EmptyState title="Start the conversation" body="Send a message if you have a question about your project." />
  return <div className="message-list">{rows.map(row => <article className={`message-bubble ${row.sender_id === profile.id ? 'mine' : ''}`} key={row.id}><p>{String(row.body)}</p><small>{formatDate(String(row.created_at ?? ''))} · {row.sender_id === profile.id ? 'You' : 'JBD Starr'}</small></article>)}</div>
}

function NotificationList({ rows }: { rows: Row[] }) {
  if (!rows.length) return <EmptyState title="All caught up" body="New leads, submitted bids, and client change order decisions will show here." />
  return <div className="record-list">{rows.map(row => <div className="notification-row" key={row.id}><span className="notification-dot" /><div><strong>{String(row.title ?? row.type ?? 'Update')}</strong><small>{String(row.body ?? '')} · {formatDate(String(row.created_at ?? ''))}</small></div></div>)}</div>
}

function ProjectForm({ profile, onClose, refreshData }: { profile: Profile; onClose: () => void; refreshData: () => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    const data = Object.fromEntries(new FormData(event.currentTarget).entries())
    setBusy(true); setError('')
    const { data: created, error: insertError } = await supabase.from('projects').insert({
      name: data.name, address: data.address, client_name: data.client_name || null,
      client_email: data.client_email || null, status: data.status, start_date: data.start_date || null,
      created_by: profile.id,
    }).select('id').single()
    if (insertError) { setError(insertError.message); setBusy(false); return }
    const { error: financialError } = await supabase.from('project_financials').insert({ project_id: created.id, budget: Number(data.budget || 0), outstanding: Number(data.budget || 0) })
    if (financialError) { setError(financialError.message); setBusy(false); return }
    refreshData(); onClose()
  }
  return <Modal title="Create project" onClose={onClose}><form className="form-grid" onSubmit={submit}><label>Project name<input name="name" required /></label><label>Client name<input name="client_name" /></label><label>Client email<input name="client_email" type="email" /></label><label>Address<input name="address" required /></label><label>Budget (CAD)<input name="budget" type="number" min="0" step="0.01" /></label><label>Project stage<select name="status" defaultValue="lead_received">{PROJECT_STATUS.map(status => <option key={status} value={status}>{stageLabel(status)}</option>)}</select></label><label>Start date<input name="start_date" type="date" /></label>{error && <p className="form-error">{error}</p>}<button className="button button-gold full-width" disabled={busy}>{busy ? 'Creating…' : 'Create project'}</button></form></Modal>
}

function RecordForm({ table, projectId, onClose, refreshData }: { table: string; projectId?: string; onClose: () => void; refreshData: () => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { rows: projects } = useRows('projects')
  const labels: Record<string, [string, string, string?][]> = {
    cost_entries: [['description', 'Description'], ['amount', 'Amount (CAD)', 'number'], ['category', 'Category', 'category']],
    tasks: [['title', 'Task title'], ['type', 'Type', 'tasktype'], ['due_date', 'Due date', 'date'], ['assigned_to_email', 'Assigned subcontractor email', 'email']],
    milestones: [['title', 'Milestone title'], ['due_date', 'Due date', 'date']],
    leads: [['name', 'Name'], ['email', 'Email', 'email'], ['phone', 'Phone'], ['project_type', 'Project type'], ['message', 'Project details', 'textarea']],
    estimates: [['title', 'Estimate title'], ['amount', 'Amount (CAD)', 'number'], ['status', 'Status']],
    payments: [['description', 'Payment description'], ['amount', 'Amount (CAD)', 'number'], ['due_date', 'Due date', 'date'], ['status', 'Status']],
    bids: [['trade', 'Trade'], ['description', 'Bid details', 'textarea'], ['subcontractor_email', 'Subcontractor email', 'email']],
    change_orders: [['title', 'Change title'], ['description', 'Scope details', 'textarea'], ['amount', 'Amount (CAD)', 'number']],
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    const data = Object.fromEntries(new FormData(event.currentTarget).entries())
    const payload: Record<string, unknown> = { ...data }
    if (data.amount) payload.amount = Number(data.amount)
    if (projectId) payload.project_id = projectId
    if (table === 'tasks' && !data.type) payload.type = 'task'
    if (table === 'payments' && !data.status) payload.status = 'pending'
    if (table === 'leads') payload.status = 'new'
    setBusy(true); setError('')
    const { error: insertError } = await supabase.from(table).insert(payload)
    if (insertError) { setError(insertError.message); setBusy(false); return }
    refreshData(); onClose()
  }
  const fields = labels[table] ?? []
  const needsProject = !projectId && ['estimates', 'payments', 'bids'].includes(table)
  return <Modal title={`Add ${table.replaceAll('_', ' ').replace(/s$/, '')}`} onClose={onClose}><form className="form-grid" onSubmit={submit}>{needsProject && <label>Project<select name="project_id" required defaultValue=""><option value="" disabled>Select a project</option>{projects.map(project => <option value={project.id} key={project.id}>{String(project.name)}</option>)}</select></label>}{fields.map(([name, label, type]) => <label key={name}>{label}{type === 'textarea' ? <textarea name={name} rows={3} /> : type === 'category' ? <select name={name} required><option value="materials">Materials</option><option value="labor">Labour</option><option value="subcontractor">Subcontractor</option><option value="equipment">Equipment</option><option value="other">Other</option></select> : type === 'tasktype' ? <select name={name}><option value="task">Task</option><option value="punch_item">Punch item</option></select> : <input name={name} type={type ?? 'text'} required={!['assigned_to_email'].includes(name)} />}</label>)}{projectId && <input type="hidden" name="project_id" value={projectId} />}{error && <p className="form-error">{error}</p>}<button className="button button-gold full-width" disabled={busy}>{busy ? 'Saving…' : 'Save record'}</button></form></Modal>
}

async function uploadProjectFile(projectId: string, file: File) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '-')
  const path = `${projectId}/${crypto.randomUUID()}-${safeName}`
  const { error } = await supabase.storage.from('project-files').upload(path, file, { contentType: file.type, upsert: false })
  if (error) throw error
  return path
}

function ProjectDocuments({ rows, projectId, profile, refreshData }: { rows: Row[]; projectId: string; profile: Profile; refreshData: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function upload(file?: File) {
    if (!file || !supabase) return
    setBusy(true); setError('')
    try {
      const path = await uploadProjectFile(projectId, file)
      const { error: saveError } = await supabase.from('documents').insert({
        project_id: projectId, name: file.name, category: 'project document', file_path: path, uploaded_by: profile.id,
      })
      if (saveError) {
        await supabase.storage.from('project-files').remove([path])
        throw saveError
      }
      refreshData()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally { setBusy(false) }
  }
  return <div><div className="upload-control"><label className="button button-light">{busy ? 'Uploading…' : 'Upload file'}<input type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp" disabled={busy} onChange={event => { void upload(event.currentTarget.files?.[0]); event.currentTarget.value = '' }} /></label><small>PDF, Word, or image · max 50 MB</small></div>{error && <p className="form-error upload-error">{error}</p>}{rows.length ? rows.map(row => <div className="document-row" key={row.id}><FileText size={18} /><div><strong>{String(row.name)}</strong><small>{String(row.category ?? 'Project document')} · {formatDate(String(row.created_at ?? ''))}</small></div><DownloadLink path={String(row.file_path)} /></div>) : <p className="muted small-pad">No files uploaded.</p>}</div>
}

function DailyLogForm({ projectId, profile, onClose, refreshData }: { projectId: string; profile: Profile; onClose: () => void; refreshData: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    const form = event.currentTarget
    const data = Object.fromEntries(new FormData(form).entries())
    const photos = new FormData(form).getAll('photos').filter((file): file is File => file instanceof File && file.size > 0)
    const uploaded: string[] = []
    setBusy(true); setError('')
    try {
      for (const photo of photos) uploaded.push(await uploadProjectFile(projectId, photo))
      const { error: saveError } = await supabase.from('project_updates').insert({
        project_id: projectId, title: data.title, body: data.body, photo_paths: uploaded, created_by: profile.id,
      })
      if (saveError) {
        await supabase.storage.from('project-files').remove(uploaded)
        throw saveError
      }
      refreshData(); onClose()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally { setBusy(false) }
  }
  return <Modal title="Add daily log" onClose={onClose}><form className="form-grid" onSubmit={submit}><label className="wide-field">Log title<input name="title" required /></label><label className="wide-field">Work completed<textarea name="body" rows={4} required /></label><label className="wide-field">Photos<input name="photos" type="file" multiple accept="image/jpeg,image/png,image/webp" /></label>{error && <p className="form-error">{error}</p>}<button className="button button-gold full-width" disabled={busy}>{busy ? 'Saving…' : 'Publish daily log'}</button></form></Modal>
}

function AdminMessages({ projectId, profile, refresh, refreshData }: { projectId: string; profile: Profile; refresh: number; refreshData: () => void }) {
  const { rows } = useRows('messages', '*', refresh, [['eq', 'project_id', projectId], ['order', 'created_at', true]])
  const [draft, setDraft] = useState('')
  async function send(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !draft.trim()) return
    const { error } = await supabase.from('messages').insert({ project_id: projectId, sender_id: profile.id, body: draft.trim() })
    if (error) alert(error.message)
    else { setDraft(''); refreshData() }
  }
  return <section className="panel"><div className="panel-heading"><div><p className="eyebrow">CLIENT CONVERSATION</p><h3>Messages</h3></div></div><MessageList rows={rows} profile={profile} /><form className="message-form" onSubmit={send}><input aria-label="Write a project message" value={draft} onChange={event => setDraft(event.target.value)} placeholder="Reply to your client…" required /><button className="button button-dark" aria-label="Send reply"><Send size={17} /></button></form></section>
}

function DownloadLink({ path }: { path: string }) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    if (!supabase || !path) return
    let active = true
    void supabase.storage.from('project-files').createSignedUrl(path, 300).then(({ data, error: signingError }) => {
      if (!active) return
      if (signingError) setError(signingError.message)
      else setUrl(data.signedUrl)
    })
    return () => { active = false }
  }, [path])
  if (error) return <span className="file-link-error" title={error}>Unavailable</span>
  return url ? <a className="text-button" href={url} target="_blank" rel="noreferrer">Open <ArrowUpRight size={14} /></a> : <span className="file-link-pending">Loading…</span>
}

function SignedPhotoGallery({ paths }: { paths: string[] }) {
  return paths.length ? <div className="photo-gallery">{paths.map(path => <SignedPhoto key={path} path={path} />)}</div> : null
}

function SignedPhoto({ path }: { path: string }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!supabase) return
    let active = true
    void supabase.storage.from('project-files').createSignedUrl(path, 300).then(({ data }) => {
      if (active && data) setUrl(data.signedUrl)
    })
    return () => { active = false }
  }, [path])
  return url ? <a href={url} target="_blank" rel="noreferrer"><img src={url} alt="Project progress" loading="lazy" /></a> : null
}

function LeadForm() {
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) { setError('The inquiry form is temporarily unavailable. Please contact JBD Starr directly.'); return }
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form).entries())
    const { error: insertError } = await supabase.from('leads').insert(values)
    if (insertError) setError(insertError.message)
    else setSent(true)
  }
  return <main className="lead-page"><header className="lead-header"><Link to="/" className="brand"><span className="brand-mark">J</span><span>JBD <b>STARR</b><small>BUILDING WITH PURPOSE</small></span></Link><Link to="/" className="text-button">Portal sign in <ChevronRight size={15} /></Link></header><section className="lead-content"><p className="eyebrow">START A CONVERSATION</p><h1>Let’s talk about<br /><em>your project.</em></h1><p>Tell us what you’re planning. We’ll be in touch to learn more about your renovation in Brampton and the surrounding area.</p>{sent ? <div className="success-card"><Check size={22} /><div><strong>Thank you for reaching out.</strong><p>Your inquiry has been sent to JBD Starr.</p></div></div> : <form className="lead-form" onSubmit={submit}><div className="form-grid"><label>Your name<input name="name" required /></label><label>Email address<input name="email" type="email" required /></label><label>Phone<input name="phone" type="tel" /></label><label>Project type<input name="project_type" placeholder="e.g. Bathroom renovation" required /></label><label className="wide-field">Project details<textarea name="message" rows={4} required placeholder="What are you looking to build or renovate?" /></label></div>{error && <p className="form-error">{error}</p>}<button className="button button-gold">Send inquiry <ArrowUpRight size={16} /></button></form>}</section></main>
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}><section className="modal"><div className="modal-heading"><h3>{title}</h3><button className="icon-button" onClick={onClose} aria-label="Close"><X size={19} /></button></div>{children}</section></div>
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return <div className="empty-state"><span><FileText size={19} /></span><strong>{title}</strong><p>{body}</p></div>
}
function ErrorBanner({ message }: { message: string }) { return <div className="error-banner" role="alert">{message}</div> }

export default App
