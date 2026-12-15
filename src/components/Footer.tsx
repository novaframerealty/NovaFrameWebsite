import { Link } from 'react-router-dom'

export default function Footer() {
  return (
    <footer className="bg-gray-100 dark:bg-gray-900 border-t border-gray-200 dark:border-gray-700">
      <div className="max-w-7xl mx-auto px-4 py-6 flex flex-col md:flex-row gap-4 items-center justify-between text-sm text-gray-600 dark:text-gray-300">
        <p>
          &copy; {new Date().getFullYear()} NovaFrame Realty. Websites for
          Frisco agents and local businesses.
        </p>
        <nav className="flex gap-4">
          <Link to="/services" className="hover:text-primary">
            Services
          </Link>
          <Link to="/software" className="hover:text-primary">
            Software
          </Link>
          <Link to="/contact" className="hover:text-primary">
            Contact
          </Link>
        </nav>
      </div>
    </footer>
  )
}
