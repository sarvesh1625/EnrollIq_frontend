import { NavLink, useNavigate } from 'react-router-dom'
import { useState, useEffect } from 'react'
import api from '../api/axios'
import { useAuth } from '../context/AuthContext'
import BranchSwitcher from './BranchSwitcher'
import { SchoolLogo, useSchoolBrand } from './SchoolBrand'

const ROLE_ALLOWED = {
  chairman:          null,
  admin:             null,
  staff:             ['/leads','/students','/attendance','/exams','/communication','/parent-messages'],
  teacher:           ['/students','/attendance','/exams','/parent-messages'],
  accountant:        ['/fees','/payment-settings','/analytics'],
  receptionist:      ['/leads','/admissions'],
  transport_manager: ['/transport'],
}

const ROLE_HOME = {
  chairman:          '/chairman',
  admin:             '/dashboard',
  staff:             '/staff-dashboard',
  teacher:           '/teacher-dashboard',
  accountant:        '/accountant-dashboard',
  receptionist:      '/receptionist-dashboard',
  transport_manager: '/transport-dashboard',
}

const ROLE_META = {
  chairman:          { label:'Chairman',       color:'#92400e', bg:'#fef3c7' },
  admin:             { label:'Admin',          color:'#7c3aed', bg:'#f5f3ff' },
  staff:             { label:'Staff',          color:'#2563eb', bg:'#eff6ff' },
  teacher:           { label:'Teacher',        color:'#059669', bg:'#f0fdf4' },
  accountant:        { label:'Accountant',     color:'#d97706', bg:'#fffbeb' },
  receptionist:      { label:'Receptionist',   color:'#db2777', bg:'#fdf2f8' },
  transport_manager: { label:'Transport Mgr',  color:'#0891b2', bg:'#f0f9ff' },
}

const NAV = [
  { section: 'Main' },
  { to:'/dashboard',      icon:'◧',  label:'Dashboard'     },
  { to:'/leads',          icon:'◈',  label:'Leads'         },
  { to:'/pipeline',       icon:'⊡',  label:'Pipeline'      },
  { to:'/counsellors',    icon:'☰',  label:'Counsellors'   },
  { to:'/admissions',     icon:'✦',  label:'Admissions'    },
  { to:'/students',       icon:'◉',  label:'Students'      },
    { to:'/kit',       icon:'🎒',  label:'School Kit'      },
  { section: 'Academic' },
  { to:'/attendance',     icon:'✓',  label:'Attendance'    },
  { to:'/exams',          icon:'✎',  label:'Exams'         },
  { to:'/daily-updates',  icon:'📔', label:'Daily Updates', feature:'daily_diary' },
  { to:'/timetable', icon:'🗓', label:'Timetable' },
  { section: 'Finance & Ops' },
  { to:'/fees',           icon:'◎',  label:'Fees'          },
  { to:'/payment-settings', icon:'💳', label:'Online Payments' },
  { to:'/transport',      icon:'⬡',  label:'Transport'     },
  { to:'/communication',  icon:'✉',  label:'Communication' },
  { to:'/posters',        icon:'🎉', label:'Posters'       },
  { section: 'Growth' },
  { to:'/analytics',      icon:'↗',  label:'Analytics'     },
  { section: 'Settings' },
  { to:'/roles',          icon:'⊛',  label:'Roles'         },
  { to:'/school-profile', icon:'🌐', label:'Public Profile' },
  { to:'/ads',            icon:'📣', label:'Ads'           },
  { to:'/settings',       icon:'⚙',  label:'Settings'      },
  { to:'/school-branding', icon:'🏫', label:'School Logo'   },
  { to:'/tracking', icon:'🛰️', label:'Live Tracking' },
// { to:'/cameras',  icon:'📹', label:'Cameras' },
{ to:'/academic', icon:'🎓', label:'Academic Year' },
{ to:'/audit-log', icon:'🧾', label:'Audit log' },
{ to:'/exam-duties', icon:'📋', label:'Exam duties' },
{ to:'/safety-alerts', icon:'🚨', label:'Safety Alerts' },
  { to:'/parent-logins', icon:'🔑', label:'Parent Logins' },
  { to:'/school-calendar', icon:'📅', label:'School Calendar' },
  { to:'/parent-messages', icon:'💬', label:'Parent Messages' },
]

export default function Sidebar({ onClose, mobile }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [features, setFeatures] = useState({})
  const brand = useSchoolBrand()
  useEffect(() => {
    api.get('/features/mine').then(r => setFeatures(r.data.features || {})).catch(() => setFeatures({}))
  }, [])
  const role = user?.role || 'admin'
  const meta = ROLE_META[role] || ROLE_META.admin
  // an unknown role (e.g. a typo in the database) must not crash the whole app: show no pages instead of throwing
  const allowed  = Object.prototype.hasOwnProperty.call(ROLE_ALLOWED, role) ? ROLE_ALLOWED[role] : []
  const homeLink = ROLE_HOME[role] || '/dashboard'
  // chairman and admin both get the full menu; chairman is the owner role above branch admins
  const isAdminLike = role === 'admin' || role === 'chairman'

  // lead counsellors can always open Leads and Pipeline, whatever their role
  const counsellorPages = user?.is_counsellor ? ['/leads', '/pipeline'] : []
  const canSee = (to) => !to || allowed === null || allowed.includes(to) || counsellorPages.includes(to)

  const go = () => { if (onClose) onClose() }

  const handleLogout = () => {
    logout()
    navigate('/login')
    if (onClose) onClose()
  }

  return (
    <>
      {/* Logo */}
      <div className="sb-logo" style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
        <div style={{ display:'flex', alignItems:'center', gap:10, minWidth:0 }}>
          <SchoolLogo size={38} />
          <div style={{ minWidth:0 }}>
            <p style={{ fontFamily:'Georgia, serif', fontWeight:700, fontSize:15, lineHeight:1.2, color:'var(--c-ink)',
              overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', maxWidth:140 }}
              title={brand?.name || user?.school_name}>
              {brand?.name || user?.school_name || 'EnrollIQ'}
            </p>
            <p style={{ fontSize:10, color:'var(--c-muted)', marginTop:2 }}>Powered by Enroll<span style={{ color:'var(--c-brand)', fontWeight:700 }}>IQ</span></p>
          </div>
        </div>
        {mobile && (
          <button onClick={onClose}
            style={{ background:'none', border:'none', cursor:'pointer', fontSize:22, color:'var(--c-muted)', lineHeight:1 }}>
            ×
          </button>
        )}
      </div>

      {/* User */}
      <div className="sb-user">
        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
          <div className="sb-avatar">{user?.name?.[0]?.toUpperCase() || 'U'}</div>
          <div style={{ minWidth:0 }}>
            <p className="sb-name" style={{ overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
              {user?.name || 'User'}
            </p>
            <span className="sb-role" style={{ background: meta.bg, color: meta.color }}>
              {meta.label}
            </span>
          </div>
        </div>
      </div>

      {/* Branch switcher (enterprise multi-branch; shows only if 2+ branches) */}
      {isAdminLike && <BranchSwitcher variant="sidebar" />}

      {/* Nav */}
      <nav className="sb-nav">
        {/* Dashboard always first */}
        <NavLink to={homeLink} onClick={go}
          className={({ isActive }) => `sb-link ${isActive ? 'active' : ''}`}>
          <span className="icon">◧</span>
          Dashboard
        </NavLink>

        {NAV.map((item, i) => {
          if (item.section) {
            // Only show section header if admin or has items in this section
            const hasItems = NAV.slice(i+1).some(n => n.to && canSee(n.to) && !n.section)
            if (!hasItems || (!isAdminLike && item.section === 'Growth' && !canSee('/analytics'))) return null
            if (!isAdminLike && !['Finance & Ops','Academic','Main'].includes(item.section) &&
                !NAV.slice(i+1, NAV.findIndex((n,j) => j > i && n.section)).some(n => n.to && canSee(n.to))) return null
            return isAdminLike ? (
              <p key={i} className="sb-section-label">{item.section}</p>
            ) : null
          }
          if (!canSee(item.to)) return null
          if (item.to === homeLink || (item.to === '/dashboard' && role !== 'chairman')) return null
          if (item.feature && !features[item.feature]) return null
          return (
            <NavLink key={item.to} to={item.to} onClick={go}
              className={({ isActive }) => `sb-link ${isActive ? 'active' : ''}`}>
              <span className="icon">{item.icon}</span>
              {item.label}
            </NavLink>
          )
        })}
      </nav>

      {/* Footer */}
      <div className="sb-footer">
        <button onClick={handleLogout} className="sb-link"
          style={{ color:'var(--c-muted)' }}
          onMouseEnter={e => { e.currentTarget.style.background='var(--c-red-lt)'; e.currentTarget.style.color='var(--c-red)' }}
          onMouseLeave={e => { e.currentTarget.style.background=''; e.currentTarget.style.color='var(--c-muted)' }}>
          <span className="icon">⏻</span>
          Logout
        </button>
      </div>
    </>
  )
}