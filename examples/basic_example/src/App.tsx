import { SheetTabs } from "@bucky24/spreadsheet";

export default function App() {
  return <div>
    <SheetTabs
      pages={{'sample': "blah,blah"}}
    />
  </div>
}