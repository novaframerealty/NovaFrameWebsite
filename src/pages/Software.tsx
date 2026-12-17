import { Link } from 'react-router-dom'

export default function Software() {
  return (
    <div className="max-w-3xl mx-auto px-4 py-12">
      <h1 className="text-3xl font-heading mb-4">
        Property management software
      </h1>
      <p className="mb-4 text-gray-600 dark:text-gray-300">
        Nova Frame Realty is building software to help landlords and property
        managers run their day to day work in one place.
      </p>
      <ul className="list-disc list-inside space-y-1 mb-6">
        <li>Automated property listings management</li>
        <li>Maintenance and task tracking dashboard</li>
        <li>Real-time analytics with export options</li>
      </ul>
      <Link to="/contact" className="btn">
        Ask about early access
      </Link>
    </div>
  )
}
