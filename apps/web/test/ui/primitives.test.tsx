// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CheckCircle2, MapPin } from 'lucide-react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Modal,
  Select,
  Skeleton,
  Toast,
} from '@/components/ui';

describe('Accessible UI Primitives (FE-003)', () => {
  it('renders Button with min-h-11 touch target, handles click, and exposes aria-busy when loading', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    const { rerender } = render(
      <Button onClick={onClick} leftIcon={<MapPin className="h-4 w-4" />}>
        Buscar
      </Button>,
    );

    const button = screen.getByRole('button', { name: 'Buscar' }) as HTMLButtonElement;
    expect(button.className).toContain('min-h-11');

    await user.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <Button isLoading onClick={onClick}>
        Buscar
      </Button>,
    );
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
  });

  it('associates Input label, helper text, and accessible error alert via aria-describedby', () => {
    const { rerender } = render(
      <Input label="Correo electrónico" helperText="Usaremos este email para enviarte el QR." />,
    );

    const input = screen.getByLabelText('Correo electrónico');
    expect(input.className).toContain('min-h-11');
    expect(input.getAttribute('aria-invalid')).toBeNull();

    rerender(<Input label="Correo electrónico" error="Ingresá un correo válido" />);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Ingresá un correo válido');
    expect(input.getAttribute('aria-describedby')).toContain(alert.id);
  });

  it('renders Select with options, label association, and error state', () => {
    render(
      <Select
        label="Deporte"
        defaultValue="PADEL"
        options={[
          { value: 'PADEL', label: 'Pádel' },
          { value: 'FUTBOL_5', label: 'Fútbol 5' },
        ]}
        error="Seleccioná un deporte"
      />,
    );

    const select = screen.getByLabelText('Deporte') as HTMLSelectElement;
    expect(select.value).toBe('PADEL');
    expect(select.className).toContain('min-h-11');
    expect(screen.getByRole('alert').textContent).toContain('Seleccioná un deporte');
  });

  it('renders Badge with semantic icon and text label, Card composition, and Skeleton aria-hidden', () => {
    const { container } = render(
      <Card>
        <CardHeader>
          <CardTitle>El Galpón Pádel</CardTitle>
          <CardDescription>Palermo, CABA</CardDescription>
        </CardHeader>
        <CardContent>
          <Badge variant="success" icon={<CheckCircle2 className="h-3.5 w-3.5" />}>
            Disponible
          </Badge>
          <Skeleton className="h-4 w-24" />
        </CardContent>
      </Card>,
    );

    expect(screen.getByText('El Galpón Pádel')).not.toBeNull();
    expect(screen.getByText('Disponible')).not.toBeNull();
    expect(container.querySelector('[aria-hidden="true"].animate-pulse')).not.toBeNull();
  });

  it('handles Modal dialog semantics, Escape key dismissal, and close button', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(
      <Modal
        open
        onClose={onClose}
        title="Confirmar reserva"
        description="Seña online del 30% con Mercado Pago"
      >
        <p>Cancha 1 · 20:00 hs</p>
      </Modal>,
    );

    const dialog = screen.getByRole('dialog', { name: 'Confirmar reserva' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('renders Toast with appropriate live region role and accessible dismiss button', async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();

    const { rerender } = render(
      <Toast variant="success" title="Reserva confirmada" onDismiss={onDismiss} />,
    );

    expect(screen.getByRole('status').textContent).toContain('Reserva confirmada');
    await user.click(screen.getByRole('button', { name: 'Cerrar notificación' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);

    rerender(<Toast variant="danger" title="Error al procesar el pago" />);
    expect(screen.getByRole('alert').textContent).toContain('Error al procesar el pago');
  });
});
