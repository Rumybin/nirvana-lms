import { QueryClientProvider } from "@tanstack/react-query"
import { StrictMode, Suspense } from "react"
import { createRoot } from "react-dom/client"
import { createBrowserRouter, RouterProvider } from "react-router"

import "./index.css"
import { Loading, RoutePage } from "@/components/states"
import { Toaster } from "@/components/ui/toast"
import { Enter, Join, Module } from "@/entry/join"
import { Landing } from "@/entry/landing"
import { queryClient } from "@/lib/api"

type MemberPages = typeof import("@/member")
type AdminPages = typeof import("@/admin")

// Members never download the admin pages, and the other way around.
const member = (name: keyof MemberPages) => async () => ({ Component: (await import("@/member"))[name] })
const admin = (name: keyof AdminPages) => async () => ({ Component: (await import("@/admin"))[name] })

const router = createBrowserRouter([
  {
    errorElement: <RoutePage />,
    hydrateFallbackElement: <Loading />,
    children: [
      { path: "/", element: <Landing /> },
      { path: "/how", lazy: async () => ({ Component: (await import("@/entry/how")).How }) },
      { path: "/module", element: <Module /> },
      { path: "/join/:code", element: <Join /> },
      { path: "/enter/:code", element: <Enter /> },
      {
        path: "/learn",
        lazy: member("MemberShell"),
        children: [
          { index: true, lazy: member("Today") },
          { path: "courses", lazy: member("Courses") },
          { path: "courses/:id", lazy: member("CoursePage") },
          { path: "lessons/:id", lazy: member("LessonPage") },
          { path: "cards", lazy: member("Cards") },
          { path: "cards/play", lazy: member("Play") },
          { path: "skills", lazy: member("Skills") },
        ],
      },
      {
        path: "/admin",
        lazy: admin("AdminShell"),
        children: [
          { index: true, lazy: admin("Home") },
          { path: "skills", lazy: admin("Skills") },
          { path: "inbox", lazy: admin("Inbox") },
          { path: "courses", lazy: admin("Courses") },
          { path: "courses/:id", lazy: admin("CourseEditor") },
          { path: "lessons/:id", lazy: admin("LessonEditor") },
          { path: "people", lazy: admin("People") },
          { path: "calendar", lazy: admin("Calendar") },
          { path: "sheet", lazy: admin("Sheet") },
          { path: "settings", lazy: admin("Settings") },
        ],
      },
    ],
  },
])

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <Suspense fallback={<Loading />}>
        <RouterProvider router={router} />
      </Suspense>
      <Toaster />
    </QueryClientProvider>
  </StrictMode>
)
