import { useEffect, useState } from 'react'
import { NavLink } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'

const featureOptions = [
  { label: 'Build a new site', to: '/services#build-new' },
  { label: 'Improve your site', to: '/services#modify' },
]

export default function NavBar() {
  const [open, setOpen] = useState(false)
  const [featuresOpen, setFeaturesOpen] = useState(false)
  const reduceMotion = useReducedMotion()

  // The dark mode switch was removed, so clear any dark setting a visitor saved earlier
  useEffect(() => {
    document.documentElement.classList.remove('dark')
    try {
      localStorage.removeItem('theme')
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
          <NavLink to="/about" className={linkClass}>
            About
          </NavLink>
          <NavLink to="/contact" className={linkClass}>
            Contact Us
          </NavLink>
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
          <NavLink to="/about" className={linkClass} onClick={closeAll}>
            About
          </NavLink>
          <NavLink to="/contact" className={linkClass} onClick={closeAll}>
            Contact Us
          </NavLink>
        </nav>
      )}
    </header>
  )
}
