package com.ouya.share.mapper;

import com.ouya.share.domain.Category;
import org.apache.ibatis.annotations.Select;

import java.util.List;

public interface CategoryMapper {

    @Select("SELECT id, name, sort FROM category ORDER BY sort, id")
    List<Category> findAll();
}
