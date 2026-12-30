import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import CambiarMiClaveModal from './CambiarMiClaveModal'

describe('CambiarMiClaveModal', () => {
  it('pide la nueva contraseña dos veces y bloquea si no coinciden', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(<CambiarMiClaveModal onClose={vi.fn()} onSave={onSave} saving={false} />)

    await user.type(screen.getByTestId('clave-actual'), 'actual12')
    await user.type(screen.getByTestId('clave-nueva'), 'nuevaClave')
    await user.type(screen.getByTestId('clave-confirmar'), 'otraClave')
    await user.click(screen.getByRole('button', { name: 'Actualizar clave' }))

    expect(screen.getByText('Las contraseñas no coinciden')).toBeTruthy()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('guarda cuando la confirmación coincide', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(<CambiarMiClaveModal onClose={vi.fn()} onSave={onSave} saving={false} />)

    await user.type(screen.getByTestId('clave-actual'), 'actual12')
    await user.type(screen.getByTestId('clave-nueva'), 'nuevaClave')
    await user.type(screen.getByTestId('clave-confirmar'), 'nuevaClave')
    await user.click(screen.getByRole('button', { name: 'Actualizar clave' }))

    expect(onSave).toHaveBeenCalledWith({
      password_actual: 'actual12',
      password_nueva: 'nuevaClave',
    })
  })
})
