import React, { useEffect, useState } from 'react';
import CommonLayout from '../../../components/shop/common-layout';
import CheckoutPage from './common/checkout-page';
import Login from './login';

const Checkout = () => {
    const [currentUser, setCurrentUser] = useState(null);
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
        setCurrentUser(localStorage.getItem('user'));
    }, []);

    if (!mounted) return null;

    return (
        <>
            {currentUser !== null ? (
                <CommonLayout parent="home" title="checkout">
                    <CheckoutPage />
                </CommonLayout>
            ) : (
                <Login />
            )}
        </>
    );
};

export default Checkout;
