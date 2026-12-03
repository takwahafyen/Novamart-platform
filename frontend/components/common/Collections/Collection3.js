import React, { useContext, useEffect, useState } from "react";
import Slider from "react-slick";
import ProductItems from "../product-box/ProductBox1";
import { Row, Col, Container } from "reactstrap";
import CartContext from "../../../helpers/cart";
import { WishlistContext } from "../../../helpers/wishlist/WishlistContext";
import PostLoader from "../PostLoader";
import { CompareContext } from "../../../helpers/Compare/CompareContext";
import api, { API_BASE_URL } from "../../../services/api";

const SERVER_ORIGIN = API_BASE_URL.replace(/\/api$/, "");

const normalizeProduct = (product) => {
  const rawImages = Array.isArray(product.images) && product.images.length > 0
    ? product.images
    : ["/assets/images/placeholder.png"];

  const images = rawImages.map((img) => {
    if (typeof img === "string") {
      const src = img.startsWith("/uploads") ? `${SERVER_ORIGIN}${img}` : img;
      return { src };
    }
    return img;
  });

  return {
    ...product,
    id: product._id || product.id,
    _id: product._id || product.id,
    title: product.name || product.title || "Product",
    name: product.name || product.title || "Product",
    discount: product.discount || 0,
    stock: product.countInStock ?? product.stock ?? 0,
    variants: Array.isArray(product.variants) ? product.variants : [],
    images,
  };
};

const TopCollection = ({
  title,
  subtitle,
  designClass,
  noSlider,
  cartClass,
  productSlider,
  titleClass,
  noTitle,
  innerClass,
  inner,
  backImage,
}) => {
  const context = useContext(CartContext);
  const contextWishlist = useContext(WishlistContext);
  const comapreList = useContext(CompareContext);
  const quantity = context.quantity;
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState([]);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchProducts = async () => {
      try {
        const data = await api.products.getAll();
        const rawList = Array.isArray(data) ? data : data?.items || [];
        setProducts(rawList.map(normalizeProduct));
      } catch (err) {
        console.error("Error fetching products:", err);
        setError("Failed to fetch products. Please try again later.");
      } finally {
        setLoading(false);
      }
    };

    fetchProducts();
  }, []);

  return (
    <section className={designClass}>
      <Container>
        {noTitle !== "null" && (
          <div className={innerClass}>
            {subtitle && <h4>{subtitle}</h4>}
            <h2 className={inner}>{title}</h2>
            {titleClass ? (
              <hr role="tournament6" />
            ) : (
              <div className="line">
                <span></span>
              </div>
            )}
          </div>
        )}

        {loading ? (
          <Row className="mx-0 margin-default">
            {[...Array(4)].map((_, i) => (
              <Col xl="3" lg="4" col="6" key={i}>
                <PostLoader />
              </Col>
            ))}
          </Row>
        ) : error ? (
          <div className="col-12 text-center">
            <p>{error}</p>
          </div>
        ) : products.length > 0 ? (
          noSlider ? (
            <Row className="margin-default">
              {products.map((product, index) => (
                <Col xl="3" sm="6" key={product._id || index}>
                  <ProductItems
                    product={product}
                    backImage={backImage}
                    addCompare={() => comapreList.addToCompare(product)}
                    addWishlist={() => contextWishlist.addToWish(product)}
                    title={title}
                    cartClass={cartClass}
                    addCart={() => context.addToCart(product, quantity)}
                    imgSrc={product.images?.[0]?.src || "/assets/images/placeholder.png"}
                  />
                </Col>
              ))}
            </Row>
          ) : (
            <Slider {...productSlider} className="product-m no-arrow">
              {products.map((product, i) => (
                <div key={product._id || i}>
                  <ProductItems
                    product={product}
                    title={title}
                    addWishlist={() => contextWishlist.addToWish(product)}
                    addCart={() => context.addToCart(product, quantity)}
                    addCompare={() => comapreList.addToCompare(product)}
                    cartClass={cartClass}
                    backImage={backImage}
                    imgSrc={product.images?.[0]?.src || "/assets/images/placeholder.png"}
                  />
                </div>
              ))}
            </Slider>
          )
        ) : (
          <div className="col-12 text-center"></div>
        )}
      </Container>
    </section>
  );
};

export default TopCollection;
