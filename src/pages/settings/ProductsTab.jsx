import BudgetSection from './BudgetSection'
import CategoriesSection from './CategoriesSection'
import SuppliersSection from './SuppliersSection'
import ProductTypesSection from './ProductTypesSection'
import CurrenciesSection from './CurrenciesSection'

// Settings' Products tab: budget, categories, suppliers, product types and currencies.
// Loaded the first time the tab is opened (see Settings.jsx).
export default function ProductsTab({ team }) {
  return (
    <>
      <BudgetSection team={team} />
      <CategoriesSection team={team} />
      <SuppliersSection team={team} />
      <ProductTypesSection team={team} />
      <CurrenciesSection team={team} />
    </>
  )
}
