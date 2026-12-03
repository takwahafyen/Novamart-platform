import React, { Fragment } from "react";
import Link from "next/link";

const LogoImage = () => {
  return (
    <Fragment>
      <Link
        href={"/"}
        style={{
          fontWeight: 700,
          fontSize: "22px",
          letterSpacing: "2px",
          textTransform: "uppercase",
          textDecoration: "none",
          color: "inherit",
        }}
      >
        NovaMart
      </Link>
    </Fragment>
  );
};

export default LogoImage;
