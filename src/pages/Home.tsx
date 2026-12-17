import { Link } from 'react-router-dom'
import Hero from '../components/Hero'

const audiences = [
  {
    title: 'Property management companies',
    text: 'A public website plus the back office behind it: maintenance requests, owner and tenant registration, parking and request tracking, all in one place.',
  },
  {
    title: 'HOAs and community boards',
    text: 'One clear site where residents submit requests, register vehicles, find answers and reach your payment and resident portals.',
  },
  {
    title: 'Real estate agents and brokerages',
    text: 'A personal site with your listings, neighborhood pages and a lead form that sends buyers and sellers straight to you.',
  },
]

const steps = [
  {
    title: '1. Free call',
    text: 'We talk about your business, your customers and what the site needs to do.',
  },
  {
    title: '2. Design',
    text: 'You see a first draft and we refine it together until it feels right.',
  },
  {
    title: '3. Launch',
    text: 'Your site goes live on your own domain, fast and ready for phones.',
  },
  {
    title: '4. Care',
    text: 'Optional monthly care keeps it updated, backed up and secure.',
  },
]

export default function Home() {
  return (
    <div>
      <Hero className="relative min-h-[80vh] flex items-center justify-center before:absolute before:inset-0 before:bg-black/40 before:content-['']">
        <div className="relative z-10 text-center px-4 py-16 max-w-4xl">
          <h1 className="text-4xl md:text-6xl font-heading font-bold mb-6">
            Websites and apps for property managers, HOAs and real estate agents
          </h1>
          <p className="text-lg md:text-xl mb-8 text-white/90">
            Nova Frame Realty builds resident portals, request forms and agent
            websites for Frisco and Dallas-Fort Worth, so residents and clients
            get what they need without a phone call.
          </p>
          <div className="flex flex-wrap gap-4 justify-center">
            <Link to="/contact" className="btn text-lg">
              Get a free quote
            </Link>
            <a
              href="#work"
              className="inline-block px-4 py-2 rounded border border-white text-white text-lg font-medium hover:bg-white/10 transition-colors"
            >
              See our work
            </a>
            <Link
              to="/services"
              className="inline-block px-4 py-2 rounded border border-white text-white text-lg font-medium hover:bg-white/10 transition-colors"
            >
              See services and prices
            </Link>
          </div>
        </div>
      </Hero>

      <section className="py-12 bg-gray-50 dark:bg-gray-900">
        <div className="max-w-7xl mx-auto px-4">
          <h2 className="text-2xl md:text-3xl font-heading mb-8 text-center">
            Who we build for
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {audiences.map((item) => (
              <div
                key={item.title}
                className="card hover:scale-105 transition-transform"
              >
                <h3 className="text-xl font-heading mb-2">{item.title}</h3>
                <p className="text-gray-600 dark:text-gray-300">{item.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="work" className="py-12 bg-white dark:bg-gray-800">
        <div className="max-w-7xl mx-auto px-4">
          <h2 className="text-2xl md:text-3xl font-heading mb-8 text-center">
            Our work
          </h2>
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-8 items-center">
            <div className="lg:col-span-3 space-y-6">
              <figure>
                <img
                  src="/work-atb-site.webp"
                  alt="ATB Community Management public website home page, with buttons to start a request, ask the ATB Assistant or view services"
                  width={1425}
                  height={705}
                  loading="lazy"
                  className="w-full h-auto rounded-xl shadow-lg border border-gray-200 dark:border-gray-700"
                />
                <figcaption className="mt-2 text-sm text-gray-500 dark:text-gray-400">
                  The public site residents and boards use.
                </figcaption>
              </figure>
              <figure>
                <img
                  src="/work-atb-community.webp"
                  alt="ATB Community Management decision inbox, where an AI assistant lines up owner registrations for a manager to approve"
                  width={1277}
                  height={1228}
                  loading="lazy"
                  className="w-full h-auto rounded-xl shadow-lg border border-gray-200 dark:border-gray-700"
                />
                <figcaption className="mt-2 text-sm text-gray-500 dark:text-gray-400">
                  The manager&apos;s decision inbox. Resident names are hidden
                  in this picture.
                </figcaption>
              </figure>
            </div>
            <div className="lg:col-span-2">
              <p className="text-sm uppercase tracking-wide text-primary mb-2">
                Website and web app for an HOA management company
              </p>
              <h3 className="text-xl md:text-2xl font-heading mb-4">
                ATB Community Management
              </h3>
              <p className="text-gray-600 dark:text-gray-300 mb-4">
                A public website for residents and boards, plus the back office
                the management team runs every day.
              </p>
              <ul className="list-disc pl-5 space-y-2 text-gray-600 dark:text-gray-300 mb-6">
                <li>
                  Residents submit maintenance requests, register owners,
                  tenants and cars, and track a request with no login.
                </li>
                <li>
                  The ATB Assistant answers resident questions on the site.
                </li>
                <li>
                  Behind the scenes, AI prepares routine work and the manager
                  approves it. Every step can be undone.
                </li>
              </ul>
              <div className="flex flex-wrap gap-4 items-center">
                <a
                  href="https://atbmc.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn"
                >
                  Visit atbmc.com
                </a>
                <Link to="/contact" className="text-primary hover:underline">
                  Talk about your project
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="py-12 bg-gray-50 dark:bg-gray-900">
        <div className="max-w-7xl mx-auto px-4">
          <h2 className="text-2xl md:text-3xl font-heading mb-8 text-center">
            How it works
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            {steps.map((step) => (
              <div key={step.title}>
                <h3 className="text-lg font-heading mb-2 text-primary">
                  {step.title}
                </h3>
                <p className="text-gray-600 dark:text-gray-300">{step.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-12 bg-white dark:bg-gray-800">
        <div className="max-w-3xl mx-auto px-4 text-center">
          <h2 className="text-2xl md:text-3xl font-heading mb-4">
            Fast, modern and yours
          </h2>
          <p className="text-gray-600 dark:text-gray-300 mb-6">
            Every site is hand built with modern tools and hosted on a global
            network, so it loads quickly on any phone. You own your domain and
            your content. Simple sites start at $500.
          </p>
          <Link to="/contact" className="btn text-lg">
            Start your project
          </Link>
        </div>
      </section>

      <section className="py-10 bg-gray-50 dark:bg-gray-900">
        <div className="max-w-3xl mx-auto px-4 text-center">
          <p className="text-gray-600 dark:text-gray-300">
            Managing rental properties? Nova Frame Realty is also building{' '}
            <Link to="/software" className="text-primary hover:underline">
              property management software
            </Link>
            .
          </p>
        </div>
      </section>
    </div>
  )
}
