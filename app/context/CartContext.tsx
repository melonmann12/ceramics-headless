'use client';

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import type { ShopifyCart } from '@/lib/shopify/types';
import { getCartAction, addToCartAction, updateCartItemAction, removeCartItemAction } from '@/app/actions/cart';
import { isManagedGiftLine } from '@/lib/free-whisk-promotion';

interface CartContextType {
  cart: ShopifyCart | null;
  isOpen: boolean;
  isCartLoading: boolean;
  updatingLineId: string | null;
  cartError: string;
  openCart: () => void;
  closeCart: () => void;
  addCartItem: (variantId: string, quantity: number, attributes?: { key: string; value: string }[]) => Promise<void>;
  updateCartItem: (lineId: string, quantity: number) => Promise<void>;
  removeCartItem: (lineId: string) => Promise<void>;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<ShopifyCart | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isCartLoading, setIsCartLoading] = useState(true); // Loading on mount only
  const [updatingLineId, setUpdatingLineId] = useState<string | null>(null);
  const [cartError, setCartError] = useState('');
  const isMutatingRef = React.useRef(false);
  const cartVersionRef = React.useRef(0);
  
  const cartRef = React.useRef<ShopifyCart | null>(cart);
  useEffect(() => {
    cartRef.current = cart;
  }, [cart]);

  // Defensive filter to enforce Phase 6 invariant: no zero-quantity lines.
  const setValidCart = (newCart: ShopifyCart | null) => {
    cartRef.current = newCart;
    if (!newCart) {
      setCart(null);
      return;
    }
    const validEdges = newCart.lines.edges.filter(e => e.node.quantity > 0);
    setCart({
      ...newCart,
      lines: { edges: validEdges }
    });
  };

  const hasHydratedRef = React.useRef(false);

  // Initial fetch
  useEffect(() => {
    async function initCart() {
      try {
        const initialCart = await getCartAction();
        
        // Prevent late hydration from overwriting a mutation that already happened
        if (hasHydratedRef.current || cartRef.current) {
          return;
        }
        
        // Remove zero-qty lines from Shopify async if they exist in hydrated cart
        if (initialCart) {
          const zeroQtyLines = initialCart.lines.edges.filter(e => e.node.quantity <= 0);
          if (zeroQtyLines.length > 0) {
             zeroQtyLines.forEach(line => {
                removeCartItemAction(line.node.id).catch(err => console.error("Failed async remove", err));
             });
          }
        }
        
        setValidCart(initialCart);
      } catch (err) {
        console.error('Failed to init cart', err);
      } finally {
        hasHydratedRef.current = true;
        setIsCartLoading(false);
      }
    }
    initCart();
  }, []);

  const openCart = () => {
    setIsOpen(true);
    if (!isMutatingRef.current) {
      const version = cartVersionRef.current;
      getCartAction().then(fresh => {
        if (version === cartVersionRef.current) setValidCart(fresh);
      }).catch(error => console.error('Failed to refresh cart', error));
    }
  };
  const closeCart = () => setIsOpen(false);

  const addCartItem = async (variantId: string, quantity: number, attributes?: { key: string; value: string }[]) => {
    if (isMutatingRef.current) throw new Error('Please wait for your cart to update.');
    isMutatingRef.current = true;
    cartVersionRef.current++;
    setCartError('');
    try {
      const updatedCart = await addToCartAction(variantId, quantity || 1, attributes);
      setValidCart(updatedCart);
      setIsOpen(true); // Auto-open cart on add
    } finally {
      isMutatingRef.current = false;
    }
  };

  const updateCartItem = async (lineId: string, quantity: number) => {
    const currentCart = cartRef.current;
    if (!currentCart || isMutatingRef.current) return;
    if (currentCart.lines.edges.some(({ node }) => node.id === lineId && isManagedGiftLine(node))) return;

    if (quantity <= 0) {
      return removeCartItem(lineId);
    }

    setUpdatingLineId(lineId);
    isMutatingRef.current = true;
    cartVersionRef.current++;
    setCartError('');

    try {
      const updatedCart = await updateCartItemAction(lineId, quantity);
      if (!updatedCart) throw new Error('Shopify did not return an updated cart.');
      setValidCart(updatedCart);
    } catch (error) {
      console.error('Update failed.', error);
      setCartError('Could not update your cart. Please try again.');
    } finally {
      isMutatingRef.current = false;
      setUpdatingLineId(null);
    }
  };

  const removeCartItem = async (lineId: string) => {
    const currentCart = cartRef.current;
    if (!currentCart || isMutatingRef.current) return;
    if (currentCart.lines.edges.some(({ node }) => node.id === lineId && isManagedGiftLine(node))) return;
    setUpdatingLineId(lineId);
    isMutatingRef.current = true;
    cartVersionRef.current++;
    setCartError('');

    try {
      const updatedCart = await removeCartItemAction(lineId);
      if (!updatedCart) throw new Error('Shopify did not return an updated cart.');
      setValidCart(updatedCart);
    } catch (error) {
      console.error('Remove failed.', error);
      setCartError('Could not remove this item. Please try again.');
    } finally {
      isMutatingRef.current = false;
      setUpdatingLineId(null);
    }
  };

  return (
    <CartContext.Provider
      value={{
        cart,
        isOpen,
        isCartLoading,
        updatingLineId,
        cartError,
        openCart,
        closeCart,
        addCartItem,
        updateCartItem,
        removeCartItem,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (context === undefined) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
}
