import { useState, type ChangeEvent, type FormEvent } from 'react'

interface FormState {
  name: string
  company: string
  email: string
  phone: string
  projectType: string
  budget: string
  timeline: string
  website: string
  message: string
}

const emptyForm: FormState = {
  name: '',
  company: '',
  email: '',
  phone: '',
  projectType: '',
  budget: '',
  timeline: '',
  website: '',
  message: '',
}

const projectTypes = [
  'Starter site (1 page)',
  'Small business site (up to 5 pages)',
  'Real estate agent site',
  'Refresh my current site',
  'Care plan for an existing site',
  'Property management software',
  'Something else',
]

const budgets = [
  'Under $1,000',
  '$1,000 to $2,500',
  '$2,500 to $5,000',
  'Over $5,000',
  'Not sure yet',
]

const timelines = [
  'As soon as possible',
  'Within a month',
  'In 1 to 3 months',
  'Just exploring',
]

const encode = (data: Record<string, string>) =>
  Object.keys(data)
    .map((key) => encodeURIComponent(key) + '=' + encodeURIComponent(data[key]))
    .join('&')

export default function Contact() {
  const [form, setForm] = useState<FormState>(emptyForm)
  const [submitted, setSubmitted] = useState(false)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')
  const [errors, setErrors] = useState<Partial<FormState>>({})

  const validate = (): boolean => {
    const newErrors: Partial<FormState> = {}
    if (!form.name.trim()) newErrors.name = 'Please enter your name'
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email))
      newErrors.email = 'Please enter a valid email'
    if (!form.projectType)
      newErrors.projectType = 'Please choose a project type'
    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleChange = (
    e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
  ) => {
    setForm({ ...form, [e.target.name]: e.target.value })
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!validate()) return
    setSending(true)
    setSendError('')
    try {
      const res = await fetch('/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: encode({ 'form-name': 'contact', ...form }),
      })
      if (!res.ok) throw new Error(String(res.status))
      setSubmitted(true)
      setForm(emptyForm)
    } catch {
      setSendError(
        'Sorry, your message could not be sent. Please email us at support@novaframerealty.com.',
      )
    } finally {
      setSending(false)
    }
  }

  if (submitted) {
    return (
      <div className="p-8 text-center">
        <h1 className="text-2xl font-heading mb-2">Thank you!</h1>
        <p>
          Your project details are in. I&apos;ll reply within one business day
          to set up a free call.
        </p>
      </div>
    )
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 grid gap-8 md:grid-cols-2">
      <div>
        <h1 className="text-3xl font-heading mb-4">Get a free quote</h1>
        <p className="mb-4">
          Tell me a little about your business and what you need. I&apos;ll
          reply with ideas and a fixed quote, with no obligation.
        </p>
        <address className="not-italic mb-4">
          14121 Mensano Dr
          <br />
          Frisco, TX 75035
          <br />
          <a href="tel:+14698783937" className="text-primary hover:underline">
            (469) 878-3937
          </a>
          <br />
          <a
            href="mailto:support@novaframerealty.com"
            className="text-primary hover:underline"
          >
            support@novaframerealty.com
          </a>
        </address>
      </div>
      <form
        className="space-y-4"
        name="contact"
        method="POST"
        data-netlify="true"
        onSubmit={handleSubmit}
        noValidate
      >
        <input type="hidden" name="form-name" value="contact" />
        <div>
          <label className="block text-sm mb-1" htmlFor="name">
            Full name
          </label>
          <input
            className="input"
            id="name"
            type="text"
            name="name"
            autoComplete="name"
            value={form.name}
            onChange={handleChange}
          />
          {errors.name && (
            <p className="text-red-500 text-sm mt-1">{errors.name}</p>
          )}
        </div>
        <div>
          <label className="block text-sm mb-1" htmlFor="company">
            Business name (optional)
          </label>
          <input
            className="input"
            id="company"
            type="text"
            name="company"
            autoComplete="organization"
            value={form.company}
            onChange={handleChange}
          />
        </div>
        <div>
          <label className="block text-sm mb-1" htmlFor="email">
            Email
          </label>
          <input
            className="input"
            id="email"
            type="email"
            name="email"
            autoComplete="email"
            value={form.email}
            onChange={handleChange}
          />
          {errors.email && (
            <p className="text-red-500 text-sm mt-1">{errors.email}</p>
          )}
        </div>
        <div>
          <label className="block text-sm mb-1" htmlFor="phone">
            Phone (optional)
          </label>
          <input
            className="input"
            id="phone"
            type="tel"
            name="phone"
            autoComplete="tel"
            value={form.phone}
            onChange={handleChange}
          />
        </div>
        <div>
          <label className="block text-sm mb-1" htmlFor="projectType">
            What do you need?
          </label>
          <select
            className="input"
            id="projectType"
            name="projectType"
            value={form.projectType}
            onChange={handleChange}
          >
            <option value="">Choose one</option>
            {projectTypes.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
          {errors.projectType && (
            <p className="text-red-500 text-sm mt-1">{errors.projectType}</p>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-sm mb-1" htmlFor="budget">
              Budget (optional)
            </label>
            <select
              className="input"
              id="budget"
              name="budget"
              value={form.budget}
              onChange={handleChange}
            >
              <option value="">Choose one</option>
              {budgets.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm mb-1" htmlFor="timeline">
              Timeline (optional)
            </label>
            <select
              className="input"
              id="timeline"
              name="timeline"
              value={form.timeline}
              onChange={handleChange}
            >
              <option value="">Choose one</option>
              {timelines.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="block text-sm mb-1" htmlFor="website">
            Current website, if any (optional)
          </label>
          <input
            className="input"
            id="website"
            type="url"
            name="website"
            placeholder="https://"
            value={form.website}
            onChange={handleChange}
          />
        </div>
        <div>
          <label className="block text-sm mb-1" htmlFor="message">
            Anything else I should know? (optional)
          </label>
          <textarea
            className="input"
            id="message"
            name="message"
            rows={4}
            value={form.message}
            onChange={handleChange}
          />
        </div>
        {sendError && <p className="text-red-500 text-sm">{sendError}</p>}
        <button type="submit" className="btn" disabled={sending}>
          {sending ? 'Sending…' : 'Send project details'}
        </button>
      </form>
    </div>
  )
}
