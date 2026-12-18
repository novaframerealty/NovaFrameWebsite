import { Link } from 'react-router-dom'

const PHONE_DISPLAY = '(469) 878-3937'
const PHONE_LINK = 'tel:+14698783937'
const EMAIL = 'contact@novaframerealty.com'

export default function Footer() {
  return (
    <footer className="bg-gray-100 dark:bg-gray-900 border-t border-gray-200 dark:border-gray-700">
      <div className="max-w-7xl mx-auto px-4 py-8 grid gap-6 md:grid-cols-3 text-sm text-gray-600 dark:text-gray-300">
        <div>
          <p className="font-heading text-base text-gray-900 dark:text-white mb-1">
            Nova Frame Realty
          </p>
          <p>
            Websites and apps for property managers, HOAs and real estate
            agents.
          </p>
        </div>
        <div>
          <p className="font-heading text-base text-gray-900 dark:text-white mb-1">
            Contact us
          </p>
          <ul className="space-y-1">
            <li>
              <a href={PHONE_LINK} className="hover:text-primary">
                {PHONE_DISPLAY}
              </a>
            </li>
            <li>
              <a href={`mailto:${EMAIL}`} className="hover:text-primary">
                {EMAIL}
              </a>
            </li>
          </ul>
        </div>
        <nav className="flex md:justify-end gap-4 items-start">
          <Link to="/services" className="hover:text-primary">
            Services
          </Link>
          <Link to="/software" className="hover:text-primary">
            Software
          </Link>
          <Link to="/about" className="hover:text-primary">
            About
          </Link>
          <Link to="/contact" className="hover:text-primary">
            Contact
          </Link>
        </nav>
      </div>
      <div className="border-t border-gray-200 dark:border-gray-700">
        <p className="max-w-7xl mx-auto px-4 py-4 text-xs text-gray-500 dark:text-gray-400">
          &copy; {new Date().getFullYear()} Nova Frame Realty LLC. All rights
          reserved. Web design and IT services. Not a real estate brokerage.
        </p>
      </div>
    </footer>
  )
}
