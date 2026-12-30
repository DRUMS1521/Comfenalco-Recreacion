import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import UserModal from './UserModal'

const USUARIO = {
  id: 2,
  username: 'promotor.ibague',
  full_name: 'Laura Gómez',
  email: 'laura@comfenalcotolima.com',
  cargo: 'Promotor Comercial - Ibagué',
  gestor_id: '',
}

describe('UserModal — doble contraseña', () => {
  it('bloquea la creación si las contraseñas no coinciden', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(<UserModal user={null} onClose={vi.fn()} onSave={onSave} saving={false} />)

    await user.type(screen.getByPlaceholderText('Ej: María García López'), 'María García')
    await user.type(screen.getByPlaceholderText('Ej: maria.garcia'), 'maria.garcia')
    await user.type(screen.getByPlaceholderText('Ej: maria.garcia@comfenalcotolima.com'), 'maria@comfenalcotolima.com')
    await user.type(screen.getByTestId('user-password'), 'clave12')
    await user.type(screen.getByTestId('user-password-confirm'), 'otraClave')
    await user.click(screen.getByRole('button', { name: 'Crear usuario' }))

    expect(screen.getByText('Las contraseñas no coinciden')).toBeTruthy()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('crea el usuario cuando las contraseñas coinciden', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(<UserModal user={null} onClose={vi.fn()} onSave={onSave} saving={false} />)

    await user.type(screen.getByPlaceholderText('Ej: María García López'), 'María García')
    await user.type(screen.getByPlaceholderText('Ej: maria.garcia'), 'maria.garcia')
    await user.type(screen.getByPlaceholderText('Ej: maria.garcia@comfenalcotolima.com'), 'maria@comfenalcotolima.com')
    await user.type(screen.getByTestId('user-password'), 'clave12')
    await user.type(screen.getByTestId('user-password-confirm'), 'clave12')
    await user.click(screen.getByRole('button', { name: 'Crear usuario' }))

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      username: 'maria.garcia',
      password: 'clave12',
    }))
  })

  it('en edición guarda solo los datos si ambos campos de clave quedan vacíos', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(<UserModal user={USUARIO} onClose={vi.fn()} onSave={onSave} saving={false} />)

    const nombre = screen.getByDisplayValue('Laura Gómez')
    await user.clear(nombre)
    await user.type(nombre, 'Laura Gómez Ruiz')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      full_name: 'Laura Gómez Ruiz',
    }))
    expect(onSave.mock.calls[0][0].password).toBeUndefined()
  })

  it('en edición bloquea el guardado si solo un campo de clave tiene valor', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(<UserModal user={USUARIO} onClose={vi.fn()} onSave={onSave} saving={false} />)

    await user.type(screen.getByTestId('user-password'), 'nuevaClave')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(screen.getByText('Las contraseñas no coinciden')).toBeTruthy()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('en edición actualiza datos y contraseña en el mismo guardado', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(<UserModal user={USUARIO} onClose={vi.fn()} onSave={onSave} saving={false} />)

    await user.type(screen.getByTestId('user-password'), 'nuevaClave')
    await user.type(screen.getByTestId('user-password-confirm'), 'nuevaClave')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      password: 'nuevaClave',
    }))
  })
})
