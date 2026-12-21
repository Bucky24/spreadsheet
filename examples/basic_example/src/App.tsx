import { SheetTabs } from "@bucky24/spreadsheet";

export default function App() {
  return <div>
    <SheetTabs
      pages={{'sample': "blah,blah", "sample_foo": "bleh,bleh", "sample_feh": "feh, [comment]hello[/comment]feh"}}
      styles={{
        tabBarBackgroundColor: "#007700",
        tabBackgroundColor: "#00ff00",
        tabActiveBackgroundColor: "#00aa00",
      }}
    />
  </div>
}