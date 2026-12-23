// Made-up governing documents for the Cedar Hollow HOA demo. Not legal documents.
const NOTE = "Demo document with made-up content. Not a real community's rules and not legal advice.";

export const DEMO_DOCUMENTS = [
  {
    id: "doc-declaration", title: "Declaration of Covenants (Demo)", type: "declaration", effective_date: "2026-01-01", version: "1",
    visibility: "residents", status: "current", summary: "Ownership shares, assessments, use limits and leasing basics.",
    text: `${NOTE}

## Article I. Definitions
The Association is Cedar Hollow HOA (Demo). A Unit is one of the 48 homes shown on the plat. An Owner is the record owner of a Unit.

## Article II. Units and Ownership Shares
Each Unit has an ownership share listed in Exhibit A. The shares add up to 100 percent and decide each Unit's part of assessments and its vote weight.

## Article III. Assessments
Owners pay monthly assessments set by the Board in the yearly budget. Payments are due on the first of each month and are late after the fifteenth.

## Article IV. Use Restrictions
Units are for residential use. Owners may not change the outside of a Unit without written approval from the Board. Pets and parking follow the Rules and Regulations.

## Article V. Leasing
Owners may lease a Unit for six months or longer. The tenant application is due to the Board at least 14 days before move-in, and the tenant must follow the Rules and Regulations.`,
  },
  {
    id: "doc-bylaws", title: "Bylaws (Demo)", type: "bylaws", effective_date: "2026-01-01", version: "1",
    visibility: "residents", status: "current", summary: "Members, voting, quorum, proxies, the Board and meetings.",
    text: `${NOTE}

## Article I. Name
The name of the association is Cedar Hollow HOA (Demo).

## Article II. Members and Voting
Every Owner is a member. Votes count by ownership share. Quorum for a members' meeting is 40 percent of the ownership shares, present in person, by proxy or by ballot. Owners may vote by proxy or by electronic ballot.

## Article III. Notice of Meetings
The Board sends notice of the annual meeting at least 30 days before it, by email to owners who agreed to electronic notice and by mail to everyone else.

## Article IV. Board of Directors
The Board has five directors elected for two-year terms. The Board adopts the budget, sets assessments, enforces the rules and hires the managing agent.

## Article V. Meetings
The annual meeting is held in the first quarter of each year. Special meetings may be called by the Board or by owners holding 20 percent of the shares.`,
  },
  {
    id: "doc-rules", title: "Rules and Regulations (Demo)", type: "rules", effective_date: "2026-03-01", version: "2",
    visibility: "residents", status: "current", summary: "Pets, parking, trash, pool, quiet hours, leasing, changes and fines.",
    text: `${NOTE}

## Section 1. General
These rules apply to owners, tenants and guests. Owners are responsible for their tenants and guests.

## Section 2. Pets
Each unit may keep up to 2 pets. Dogs must weigh 40 pounds or less. Wolf hybrids are not allowed. Pets must be on a leash in common areas, and owners must pick up pet waste right away. Register every pet with the household registration.

## Section 3. Parking and Vehicles
Each household may register up to 2 vehicles, which get a parking decal. Visitor cars may park in visitor spaces for up to 72 hours. Cars parked in a fire lane or without a decal in a reserved space may be towed at the owner's cost.

## Section 4. Trash and Recycling
Trash pickup is Monday and Thursday mornings, and recycling is Thursday. Put bags in the bins by 7 AM. Large items need a scheduled bulk pickup.

## Section 5. Pool
The pool is open May through September, 8 AM to 9 PM. No glass at the pool. Children under 14 must be with an adult. Each unit may bring up to 4 guests.

## Section 6. Noise and Quiet Hours
Quiet hours are 10 PM to 7 AM. Construction and moving are allowed 8 AM to 6 PM on weekdays and 9 AM to 5 PM on Saturdays.

## Section 7. Leasing
Leases must be six months or longer. Send the tenant application, including pets and vehicles, at least 14 days before move-in. Short-term rentals are not allowed.

## Section 8. Architectural Changes
Changes to doors, windows, patios, paint colors or landscaping need written Board approval before work starts. Send the request form with drawings and the contractor's name.

## Section 9. Fines
The first violation gets a written warning. A second violation within 12 months is a $50 fine, and each one after that is $100. Owners may ask for a hearing with the Board within 30 days.`,
  },
  {
    id: "doc-collections", title: "Collection Policy (Demo, staff only)", type: "policy", effective_date: "2026-01-01", version: "1",
    visibility: "staff", status: "current", summary: "Steps for late assessments. Staff only.",
    text: `${NOTE}

## Section 1. Late Notices
A reminder goes out after the fifteenth. A second notice goes out after 30 days.

## Section 2. Payment Plans
Owners may ask for a payment plan of up to 12 months. The Board approves each plan.`,
  },
];
