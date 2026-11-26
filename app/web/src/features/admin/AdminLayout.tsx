import { NavLink, Outlet } from 'react-router-dom'

export function AdminLayout() {
  return (
    <>
      <h1 className="page-title">Administration</h1>
      <nav className="subnav">
        <NavLink end to="/admin" className="subnav-link">
          Dashboard
        </NavLink>
        <NavLink to="/admin/users" className="subnav-link">
          Users
        </NavLink>
        <NavLink to="/admin/audit" className="subnav-link">
          Audit log
        </NavLink>
        <NavLink to="/admin/settings" className="subnav-link">
          Settings
        </NavLink>
      </nav>
      <Outlet />
    </>
  )
}
