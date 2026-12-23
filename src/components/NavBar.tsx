import { useEffect, useState } from 'react'
import { NavLink } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'

const featureOptions = [
  { label: 'Build a new site', to: '/services#build-new' },
  { label: 'Improve your site', to: '/services#modify' },
]

export default function NavBar() {
  const [open, setOpen] = useState(false)
  const [dark, setDark] = useState(false)
  const [featuresOpen, setFeaturesOpen] = useState(false)
  const reduceMotion = useReducedMotion()

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    try {
      localStorage.setItem('theme', dark ? 'dark' : 'light')
    } catch {
      // Storage can be unavailable (private mode or embedded previews)
    }
  }, [dark])

  useEffect(() => {
    try {
      if (localStorage.getItem('theme') === 'dark') setDark(true)
    } catch {
      // Storage can be unavailable (private mode or embedded previews)
    }
  }, [])

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `block px-3 py-2 rounded hover:bg-primary/10 ${isActive ? 'text-primary' : 'text-gray-700 dark:text-gray-200'}`

  const closeAll = () => {
    setOpen(false)
    setFeaturesOpen(false)
  }

  return (
    <header className="bg-white dark:bg-gray-900 shadow">
      <div className="max-w-7xl mx-auto flex items-center justify-between p-4">
        <NavLink to="/" className="font-heading text-xl" onClick={closeAll}>
          <motion.span
            className="inline-block"
            animate={reduceMotion ? undefined : { opacity: [1, 0.35, 1] }}
            transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
          >
            Nova Frame Realty
          </motion.span>
        </NavLink>
        <motion.button
          className="md:hidden text-gray-700 dark:text-gray-200"
          onClick={() => setOpen(!open)}
          aria-label="Toggle menu"
          animate={{ rotate: open ? 90 : 0 }}
          transition={{ duration: 0.3 }}
        >
          {open ? (
            <svg
              className="w-6 h-6"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          ) : (
            <svg
              className="w-6 h-6"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M4 6h16M4 12h16M4 18h16"
              />
            </svg>
          )}
        </motion.button>
        <nav className="hidden md:flex items-center gap-4">
          <NavLink to="/" className={linkClass} end>
            Home
          </NavLink>
          <div
            className="relative"
            onMouseEnter={() => setFeaturesOpen(true)}
            onMouseLeave={() => setFeaturesOpen(false)}
          >
            <button
              type="button"
              onClick={() => setFeaturesOpen(!featuresOpen)}
              className="flex items-center gap-1 px-3 py-2 rounded hover:bg-primary/10 text-gray-700 dark:text-gray-200"
              aria-haspopup="true"
              aria-expanded={featuresOpen}
            >
              Services
              <svg
                className={`w-4 h-4 transition-transform ${featuresOpen ? 'rotate-180' : ''}`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M19 9l-7 7-7-7"
                />
              </svg>
            </button>
            {featuresOpen && (
              <div className="absolute left-0 top-full z-50 pt-2">
                <div className="w-52 rounded bg-white dark:bg-gray-800 shadow-lg border border-gray-200 dark:border-gray-700 py-1">
                  {featureOptions.map((item) => (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={closeAll}
                      className="block px-4 py-2 text-gray-700 dark:text-gray-200 hover:bg-primary/10"
                    >
                      {item.label}
                    </NavLink>
                  ))}
                </div>
              </div>
            )}
          </div>
          <NavLink to="/software" className={linkClass}>
            Software
          </NavLink>
          <a href="/demo/" className="block px-3 py-2 rounded hover:bg-primary/10 text-gray-700 dark:text-gray-200">
            HOA demo
          </a>
          <NavLink to="/about" className={linkClass}>
            About
          </NavLink>
          <NavLink to="/contact" className={linkClass}>
            Contact Us
          </NavLink>
          <button
            onClick={() => setDark(!dark)}
            className="ml-2 p-2 rounded hover:bg-primary/10 text-gray-700 dark:text-gray-200"
            aria-label="Toggle dark mode"
          >
            {dark ? (
              <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                <path d="M10 2a8 8 0 100 16 8 8 0 000-16zM8 10a2 2 0 114 0 2 2 0 01-4 0z" />
              </svg>
            ) : (
              <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                <path
                  fillRule="evenodd"
                  d="M10 2a8 8 0 017.446 10.032A6 6 0 0110 4a8 8 0 010-2z"
                  clipRule="evenodd"
                />
              </svg>
            )}
          </button>
        </nav>
      </div>
      {open && (
        <nav className="md:hidden bg-white dark:bg-gray-900 border-t border-gray-200 dark:border-gray-700">
          <NavLink to="/" className={linkClass} end onClick={closeAll}>
            Home
          </NavLink>
          <NavLink to="/services" className={linkClass} onClick={closeAll}>
            Services
          </NavLink>
          {featureOptions.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={closeAll}
              className="block pl-8 pr-3 py-2 rounded hover:bg-primary/10 text-gray-600 dark:text-gray-300"
            >
              {item.label}
            </NavLink>
          ))}
          <NavLink to="/software" className={linkClass} onClick={closeAll}>
            Software
          </NavLink>
          <a href="/demo/" className="block px-3 py-2 rounded hover:bg-primary/10 text-gray-700 dark:text-gray-200">
            HOA demo
          </a>
          <NavLink to="/about" className={linkClass} onClick={closeAll}>
            About
          </NavLink>
          <NavLink to="/contact" className={linkClass} onClick={closeAll}>
            Contact Us
          </NavLink>
          <button
            onClick={() => setDark(!dark)}
            className="block px-3 py-2 rounded hover:bg-primary/10 text-left w-full text-gray-700 dark:text-gray-200"
          >
            {dark ? 'Light Mode' : 'Dark Mode'}
          </button>
        </nav>
      )}
    </header>
  )
}
