import { Link } from 'react-router-dom'

export default function About() {
  return (
    <div className="max-w-3xl mx-auto px-4 py-12">
      <h1 className="text-3xl font-heading mb-2">About Nova Frame Realty</h1>
      <p className="text-lg text-primary mb-8">
        Websites, apps and IT for the property world and small businesses.
      </p>
      <h2 className="text-xl font-heading mb-2">Our mission</h2>
      <p className="mb-6 text-gray-600 dark:text-gray-300">
        Nova Frame Realty builds the websites, apps and IT systems that keep
        property managers, HOAs, condo associations, real estate agents and
        small businesses running. We design and host modern websites, build
        custom tools like resident request portals and association election
        apps, and set up and support business email, Google Workspace, Microsoft
        365, backups and everyday IT. Our goal is simple: technology that works,
        looks professional and saves our clients time.
      </p>
      <Link to="/contact" className="btn">
        Talk to us
      </Link>
    </div>
  )
}
