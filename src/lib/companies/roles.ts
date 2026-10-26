// Company classification follows sys.wolthers.com, which owns the shared
// `companies` table. sys classifies via `trading_roles` (jsonb array); the old
// `category` column is now 'importer_roaster' for almost every row, so it
// can't be used to tell buyers from hosts. `category` is kept as a fallback
// for the few legacy rows that still carry 'buyer' / 'supplier'.

type ClassifiableCompany = {
  name?: string | null
  category?: string | null
  trading_roles?: string[] | null
}

const HOST_ROLES = ['seller', 'exporter']

function roles(company: ClassifiableCompany): string[] {
  return company.trading_roles || []
}

export function isWolthersCompany(company: ClassifiableCompany): boolean {
  return (company.name || '').toLowerCase().includes('wolthers')
}

// Buyers travel with us (roasters, importers)
export function isBuyerCompany(company: ClassifiableCompany): boolean {
  if (isWolthersCompany(company)) return false
  return roles(company).includes('buyer') || company.category === 'buyer'
}

// Hosts are the exporters, farms and mills we visit
export function isHostCompany(company: ClassifiableCompany): boolean {
  if (isWolthersCompany(company)) return false
  return roles(company).some(role => HOST_ROLES.includes(role)) || company.category === 'supplier'
}
