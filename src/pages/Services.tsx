import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'

interface Package {
  id: string
  name: string
  price: string
  summary: string
  includes: string[]
}

const buildNew: Package[] = [
  {
    id: 'starter',
    name: 'Starter site',
    price: 'From $500',
    summary: 'One polished page for a business with no website yet.',
    includes: [
      'Mobile-friendly single page',
      'Contact form sent to your email',
      'Link to your Google Business Profile',
      'Basic search setup',
    ],
  },
  {
    id: 'small-business',
    name: 'Small business site',
    price: 'From $1,200',
    summary: 'A complete site that explains what you do and brings in leads.',
    includes: [
      'Up to 5 pages: Home, Services, About, Gallery or Reviews, Contact',
      'Quote or booking request form',
      'On-page search basics for each page',
      'Launch on your own domain',
    ],
  },
  {
    id: 'real-estate',
    name: 'Real estate agent site',
    price: 'From $1,500',
    summary: 'A personal site built to win buyers and sellers in your area.',
    includes: [
      'Agent bio and featured listings',
      'Neighborhood pages',
      'Lead capture form',
      'Live MLS search available as an add-on through an IDX provider',
    ],
  },
]

const modify: Package = {
  id: 'refresh',
  name: 'Website refresh',
  price: 'From $600',
  summary: 'Bring an existing site up to date without starting over.',
  includes: [
    'Modern design for your home page',
    'Fixes for phones and tablets',
    'Faster loading',
    'Clear calls to action and a working contact form',
  ],
}

const care: Package = {
  id: 'care',
  name: 'Care plan',
  price: 'From $50 per month',
  summary: 'Hosting and upkeep handled for you after launch.',
  includes: [
    'Hosting and security updates',
    'Backups and uptime checks',
    'Small text and photo edits each month',
  ],
}

function PackageCard({ item }: { item: Package }) {
  return (
    <div id={item.id} className="card flex flex-col">
      <h3 className="text-xl font-heading mb-1">{item.name}</h3>
      <p className="text-primary font-medium mb-2">{item.price}</p>
      <p className="text-gray-600 dark:text-gray-300 mb-4">{item.summary}</p>
      <ul className="list-disc list-inside space-y-1 text-gray-700 dark:text-gray-200 mb-6 flex-grow">
        {item.includes.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <Link to="/contact" className="btn text-center">
        Get a quote
      </Link>
    </div>
  )
}

export default function Services() {
  const { hash } = useLocation()

  useEffect(() => {
    if (!hash) return
    document
      .getElementById(hash.slice(1))
      ?.scrollIntoView({ behavior: 'smooth' })
  }, [hash])

  return (
    <div className="max-w-7xl mx-auto px-4 py-12">
      <h1 className="text-3xl md:text-4xl font-heading mb-4 text-center">
        Services and prices
      </h1>
      <p className="max-w-2xl mx-auto text-center text-gray-600 dark:text-gray-300 mb-12">
        Clear packages with starting prices. Every project begins with a free
        call, and you get a fixed quote before any work starts.
      </p>

      <section id="build-new" className="mb-12 scroll-mt-24">
        <h2 className="text-2xl font-heading mb-6">Build a new site</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {buildNew.map((item) => (
            <PackageCard key={item.id} item={item} />
          ))}
        </div>
      </section>

      <section id="modify" className="mb-12 scroll-mt-24">
        <h2 className="text-2xl font-heading mb-6">
          Improve your current site
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <PackageCard item={modify} />
          <PackageCard item={care} />
        </div>
      </section>

      <section className="text-center">
        <p className="text-gray-600 dark:text-gray-300 mb-4">
          Need a logo, copywriting, online booking or payments? Ask about
          add-ons.
        </p>
        <Link to="/contact" className="btn text-lg">
          Get a free quote
        </Link>
      </section>
    </div>
  )
}
